#!/usr/bin/env node
// Starts the Cohortex Hindsight server on demand and connects hosts to it.
//   start [ms] [--full-surface] | stop
//                                     start the server and wait for it, or stop it. --full-surface lists every
//                                     built-in Hindsight MCP tool, for debugging, instead of the tools Cohortex uses
//   hook start <host> [pid]           the start hook runs this only when the server does not answer: it spools the
//                                     session, starts the server and prints recalled context
//   bridge                            stdio MCP for hosts without hooks; it also starts the server
// Prompt, stop and end hooks are HTTP hooks the host posts to the server directly, so they start no process.
// A hook never fails its host: when memory is unavailable it prints nothing and exits 0.
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const home = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(readFileSync(join(home, "launcher.json"), "utf8"));
const base = `http://127.0.0.1:${config.port}`;
const windows = process.platform === "win32";
const firstPromptWaitMs = 10_000;

const delay = (ms) => new Promise((done) => setTimeout(done, ms));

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
    PYTHONPATH: [home, process.env.PYTHONPATH].filter(Boolean).join(windows ? ";" : ":"),
    PYTHONMALLOC: "malloc",
    // OpenBLAS commits about 30 MB per thread when numpy loads, and Hindsight sizes the pool at up to 16 before
    // its .env is read. One thread saves about 490 MB of commit; Hindsight sizes its ONNX sessions from OMP_NUM_THREADS instead.
    OPENBLAS_NUM_THREADS: process.env.OPENBLAS_NUM_THREADS || "1",
    ...(jemalloc ? { LD_PRELOAD: [jemalloc, process.env.LD_PRELOAD].filter(Boolean).join(":") } : {}),
    HINDSIGHT_API_HTTP_EXTENSION: "cohortex_hindsight:CohortexHttpExtension",
    HINDSIGHT_API_MCP_EXTENSION: "cohortex_hindsight:CohortexMcpExtension",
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

// The start hook runs this only when the server does not answer. The session is spooled before the server starts, so
// the server records it and saves its transcript when the host exits, even if every later hook found the server
// still starting. Everything finishes inside the host's 15 second start hook limit.
async function hookStart(host, pid) {
  const deadline = Date.now() + firstPromptWaitMs;
  const input = await readStdin();
  if (!(await healthy())) spool(host, pid, input);
  if (!(await ensureServer(Math.max(0, deadline - Date.now() - 3000)))) return;
  process.stdout.write(await post(`session-start?host=${host}&pid=${pid}`, input, Math.max(1000, deadline - Date.now())));
}

function spool(host, pid, input) {
  try {
    const body = JSON.parse(input);
    const session = host === "claude" ? body.session_id : body.sessionId;
    if (!session) return;
    const key = `${host}:${session}`;
    const dir = join(home, "spool");
    mkdirSync(dir, { recursive: true });
    const name = createHash("sha256").update(key).digest("hex").slice(0, 32);
    writeFileSync(join(dir, `${name}.json`), JSON.stringify({ host, pid, body }));
  } catch {
    // A payload that is not JSON cannot be saved later, so it is not spooled.
  }
}

async function bridge() {
  if (!(await ensureServer(600_000))) {
    console.error("Cohortex memory server did not start. See ~/.cohortex/memory/server.log.");
    process.exitCode = 1;
    return;
  }
  const session = JSON.stringify({ session: randomUUID() });
  const beat = () => post("heartbeat?host=bridge", session).catch(() => ensureServer(firstPromptWaitMs));
  await beat();
  const timer = setInterval(beat, 60_000);
  const child = spawn(windows ? "npx.cmd" : "npx", ["-y", config.mcpRemote, `${base}/mcp`], {
    stdio: "inherit", windowsHide: true, shell: windows,
  });
  const exit = await new Promise((done) => child.on("exit", (code) => done(code ?? 0)));
  clearInterval(timer);
  await post("end?host=bridge", session).catch(() => {});
  process.exitCode = exit;
}

async function stop() {
  if (!(await healthy())) return;
  await post("shutdown", "{}").catch(() => {});
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline && await healthy()) await delay(500);
  if (await healthy()) throw new Error("Cohortex memory server is still answering after shutdown.");
}

const args = process.argv.slice(2);
const [mode, event, host, pid] = args;
try {
  if (mode === "hook" && event === "start") await hookStart(host, Number.parseInt(pid, 10) || 0);
  else if (mode === "bridge") await bridge();
  else if (mode === "start") {
    const fullSurface = args.includes("--full-surface");
    const waitMs = Number(args.slice(1).find((arg) => arg !== "--full-surface")) || 600_000;
    if (!(await ensureServer(waitMs, { fullSurface }))) throw new Error("Cohortex memory server did not start. See ~/.cohortex/memory/server.log.");
  } else if (mode === "stop") await stop();
  else throw new Error("Usage: memory-launcher.mjs hook start <host> [pid] | bridge | start [ms] [--full-surface] | stop");
} catch (error) {
  if (mode === "hook") process.exitCode = 0;
  else {
    console.error(error.message);
    process.exitCode = 1;
  }
}
