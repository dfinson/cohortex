#!/usr/bin/env node
// Starts the Cohortex Hindsight server on demand and runs the hosts' hooks against it.
//   start [ms] [--full-surface] | stop
//                                     start the server and wait for it, or stop it. --full-surface lists every
//                                     built-in Hindsight MCP tool, for debugging, instead of the tools Cohortex uses
//   hook <start|prompt|stop|end|guard> <host>
//                                     a host hook. start and prompt start the server when it is down; start prints the
//                                     recalled session context. guard refuses shell commands that reach the memory
//                                     REST API or its database around the MCP tools.
// Hosts reach memory over HTTP at /mcp on the same server. A hook never fails its host: when memory is unavailable
// it prints nothing and exits 0.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const home = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(readFileSync(join(home, "launcher.json"), "utf8"));
const base = `http://127.0.0.1:${config.port}`;
const windows = process.platform === "win32";
const firstPromptWaitMs = 10_000;

const delay = (ms) => new Promise((done) => setTimeout(done, ms));

function memorySetting(name) {
  if (Object.hasOwn(process.env, name)) return process.env[name];
  let contents;
  try {
    contents = readFileSync(join(home, ".env"), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return undefined;
    throw error;
  }
  for (const line of contents.split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match?.[1] !== name) continue;
    const value = match[2];
    const quote = value[0];
    return (quote === "'" || quote === '"') && value.at(-1) === quote
      ? value.slice(1, -1)
      : value;
  }
  return undefined;
}

const disabledDistillBanks = memorySetting("COHORTEX_MEMORY_DISTILL_DISABLED_BANKS");

async function post(route, body, timeoutMs = 10_000) {
  const response = await fetch(`${base}/ext/${route}`, {
    method: "POST", body, headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`${route} answered ${response.status}`);
  return response.text();
}

async function healthy() {
  try {
    return (await fetch(`${base}/ext/health`, { signal: AbortSignal.timeout(1000) })).ok;
  } catch {
    return false;
  }
}

// One launch at a time. A lock older than a minute belongs to a launch that died.
function launchServer({ fullSurface = false } = {}) {
  const lock = join(home, "starting.lock");
  try {
    if (existsSync(lock) && Date.now() - statSync(lock).mtimeMs > 60_000) rmSync(lock, { force: true });
    closeSync(openSync(lock, "wx"));
  } catch {
    return;
  }
  // The measured footprint used jemalloc. Only Linux can preload it; elsewhere the system allocator serves.
  const jemalloc = process.platform === "linux" &&
    ["/usr/lib/x86_64-linux-gnu/libjemalloc.so.2", "/usr/lib/aarch64-linux-gnu/libjemalloc.so.2", "/usr/lib64/libjemalloc.so.2", "/usr/lib/libjemalloc.so.2"]
      .find((path) => existsSync(path));
  const env = {
    ...process.env,
    ...(disabledDistillBanks === undefined ? {} : {
      COHORTEX_MEMORY_DISTILL_DISABLED_BANKS: disabledDistillBanks,
    }),
    PYTHONPATH: [home, process.env.PYTHONPATH].filter(Boolean).join(windows ? ";" : ":"),
    PYTHONMALLOC: "malloc",
    // OpenBLAS commits about 30 MB per thread when numpy loads, and Hindsight sizes the pool at up to 16 before
    // its .env is read. One thread saves about 490 MB of commit; Hindsight sizes its ONNX sessions from OMP_NUM_THREADS instead.
    OPENBLAS_NUM_THREADS: process.env.OPENBLAS_NUM_THREADS || "1",
    ...(jemalloc ? { LD_PRELOAD: [jemalloc, process.env.LD_PRELOAD].filter(Boolean).join(":") } : {}),
    HINDSIGHT_API_HTTP_EXTENSION: "cohortex_hindsight:CohortexHttpExtension",
    HINDSIGHT_API_MCP_EXTENSION: "cohortex_hindsight:CohortexMcpExtension",
    HINDSIGHT_API_OPERATION_VALIDATOR_EXTENSION: "cohortex_hindsight:CohortexValidator",
  };
  // The installer derives mcpTools from the shipped agents, rules and skills, matched against the engine's tool catalog.
  if (fullSurface) delete env.HINDSIGHT_API_MCP_ENABLED_TOOLS;
  else if (config.mcpTools?.length) env.HINDSIGHT_API_MCP_ENABLED_TOOLS = config.mcpTools.join(",");
  if (windows) return launchWindowsServer(env, lock);
  const log = openSync(join(home, "server.log"), "a");
  const child = spawn(config.command, [], { cwd: home, detached: true, stdio: ["ignore", log, log], env });
  const launch = { exited: false };
  // A server that exits during startup (for example a model that fails verification) ends the wait at once.
  child.on("error", () => { launch.exited = true; });
  child.on("exit", () => { launch.exited = true; rmSync(lock, { force: true }); });
  child.unref();
  closeSync(log);
  return launch;
}

// Windows processes created by Node or .NET inherit every inheritable handle, so a server started from a hook would
// hold its host's output pipes open and a caller capturing the host's output would never see it end. ShellExecute,
// which Start-Process uses when nothing is redirected, inherits no handles; cmd.exe then writes the server's log.
function launchWindowsServer(env, lock) {
  const script = "$p = Start-Process -PassThru -WindowStyle Hidden -WorkingDirectory $env:COHORTEX_MEMORY_HOME " +
    "-FilePath $env:ComSpec -ArgumentList ('/d /s /c \"\"' + $env:COHORTEX_MEMORY_COMMAND + '\" >> \"' + " +
    "$env:COHORTEX_MEMORY_LOG + '\" 2>&1\"'); $p.Id";
  const launch = { exited: false, pid: 0 };
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    windowsHide: true,
    stdio: ["ignore", "pipe", "ignore"],
    env: { ...env, COHORTEX_MEMORY_HOME: home, COHORTEX_MEMORY_COMMAND: config.command, COHORTEX_MEMORY_LOG: join(home, "server.log") },
  });
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk; });
  child.on("error", () => { launch.exited = true; rmSync(lock, { force: true }); });
  child.on("exit", () => {
    launch.pid = Number.parseInt(output.trim(), 10) || 0;
    if (!launch.pid) {
      launch.exited = true;
      rmSync(lock, { force: true });
    }
  });
  // A server that exits during startup ends the wait at once, as on other platforms.
  launch.check = () => {
    if (!launch.pid || launch.exited) return;
    try {
      process.kill(launch.pid, 0);
    } catch {
      launch.exited = true;
      rmSync(lock, { force: true });
    }
  };
  return launch;
}

async function ensureServer(waitMs, launchOptions) {
  if (await healthy()) return true;
  const launch = launchServer(launchOptions);
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    await delay(250);
    launch?.check?.();
    if (launch?.exited) return false;
    if (await healthy()) {
      rmSync(join(home, "starting.lock"), { force: true });
      return true;
    }
  }
  return false;
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8") || "{}";
}

// The session is spooled before the server starts, so the server records it once it runs, even if every later hook
// found the server still starting. Everything finishes inside the start hook's limit.
async function hookStart(host, pid, input, readside = true) {
  const deadline = Date.now() + firstPromptWaitMs;
  if (!(await healthy())) spool(host, pid, input, "start");
  if (!(await ensureServer(Math.max(0, deadline - Date.now() - 3000)))) return;
  process.stdout.write(await post(`session-start?host=${host}&pid=${pid}&readside=${readside}`, input, Math.max(1000, deadline - Date.now())));
}

function spool(host, pid, input, event) {
  try {
    const body = JSON.parse(input);
    const session = body.session_id ?? body.sessionId;
    if (!session) return;
    const key = `${host}:${session}`;
    const dir = join(home, "spool");
    mkdirSync(dir, { recursive: true });
    const name = createHash("sha256").update(key).digest("hex").slice(0, 32);
    writeFileSync(join(dir, `${name}.json`), JSON.stringify({ host, pid, event, body }));
  } catch {
    // A payload that is not JSON cannot be saved later, so it is not spooled.
  }
}

// Agents use memory through the MCP tools. A shell command that calls the REST API or opens the database would skip
// the bank resolution, the recall shape and the refused tools, so the shell guard refuses it.
const loopback = String.raw`(?:127\.0\.0\.1|localhost|\[::1\]|0\.0\.0\.0)`;
const bypass = new RegExp(String.raw`${loopback}:${config.port}/v1\b|\bpsql(?:\.exe)?\b`, "i");
const refusal = "Use the Hindsight MCP tools for memory. Calling the memory REST API or its database from a shell " +
  "bypasses bank isolation and the refused operations.";

function guardReply(host, input) {
  const body = JSON.parse(input);
  const args = typeof body.toolArgs === "string" ? JSON.parse(body.toolArgs) : body.toolArgs;
  const command = body.tool_input?.command ?? args?.command;
  if (typeof command !== "string" || !bypass.test(command)) return "";
  if (host === "gemini") return JSON.stringify({ decision: "deny", reason: refusal });
  const claude = { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: refusal } };
  // Copilot CLI reads the top-level fields; the Claude shape is included for its PascalCase hook parser.
  return JSON.stringify(host === "copilot" ? { permissionDecision: "deny", permissionDecisionReason: refusal, ...claude } : claude);
}

async function hook(event, host, readside = true) {
  // The host process keeps a session open. Copilot CLI runs the hook directly, and sh -c or bash -c normally replaces
  // itself with a single command, so the parent is the host there. If a shell stays as the parent, the session closes
  // early and the next prompt only pays a cold start. A Windows shell always stays and exits with the hook, so no
  // process is sent and the server keeps the session until its end hook or a long quiet spell.
  const pid = host === "copilot" || !windows ? process.ppid : 0;
  const input = await readStdin();
  const route = `?host=${host}&pid=${pid}`;
  if (event === "guard") process.stdout.write(guardReply(host, input));
  else if (event === "start") await hookStart(host, pid, input, readside);
  else if (event === "prompt") {
    if (await ensureServer(firstPromptWaitMs)) await post(`heartbeat${route}`, input);
  } else if (event === "stop" || event === "end") {
    // A session the server cannot take now is saved and distilled from the spool once the server runs again.
    if (!(await healthy())) spool(host, pid, input, event);
    else await post(`${event}${route}`, input).catch(() => spool(host, pid, input, event));
  } else throw new Error(`Unknown hook ${event}`);
}

async function stop() {
  if (!(await healthy())) return;
  await post("shutdown", "{}").catch(() => {});
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline && await healthy()) await delay(500);
  if (await healthy()) throw new Error("Cohortex memory server is still answering after shutdown.");
}

const args = process.argv.slice(2);
const [mode, event, host, readside] = args;
try {
  if (mode === "hook") await hook(event, /^[a-z]+$/.test(host ?? "") ? host : "copilot", readside !== "false");
  else if (mode === "start") {
    const fullSurface = args.includes("--full-surface");
    const waitMs = Number(args.slice(1).find((arg) => arg !== "--full-surface")) || 600_000;
    if (!(await ensureServer(waitMs, { fullSurface }))) throw new Error("Cohortex memory server did not start. See ~/.cohortex/memory/server.log.");
  } else if (mode === "stop") await stop();
  else throw new Error("Usage: memory-launcher.mjs hook <start|prompt|stop|end|guard> <host> | start [ms] [--full-surface] | stop");
} catch (error) {
  if (mode === "hook") process.exitCode = 0;
  else {
    console.error(error.message);
    process.exitCode = 1;
  }
}
