import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createConnection } from "node:net";
import { homedir, userInfo } from "node:os";
import { join } from "node:path";
import { applyEdits, modify, parse } from "jsonc-parser";
import { copilotModel, pins } from "./pins.js";
import { capture, fail, powershell, run, succeeds, which, windows } from "./run.js";
import { launchAgentLabel, psLiteral, systemdUnitName, windowsStopScript, windowsTaskName } from "./services.js";
import { skillLockPath, uvToolInstall, uvToolPath } from "./tools.js";
import { packageRoot, readSideEnd, readSideStart, shippedMarkdown } from "./content.js";

const endpoint = (port) => `http://127.0.0.1:${port}/mcp`;
export const memoryHome = (home = homedir()) => join(home, ".cohortex", "memory");
// Hosts with memory hooks, whose start hook starts the server. Every other host reaches the same HTTP server while it
// runs and saves through the capture skill.
export const hookedHosts = {
  "github-copilot-cli": "copilot", "claude-code": "claude", codex: "codex", "gemini-cli": "gemini", "factory-droid": "droid",
};
// Ports of the Basic Memory server and its queue proxy, which earlier releases registered.
const oldPorts = [8000, 8001];
const upstreamSkillSource = "basicmachines-co/basic-memory";
const upstreamSkills = [
  "memory-agents", "memory-capture", "memory-comark", "memory-continue", "memory-curate", "memory-defrag", "memory-doctor",
  "memory-ingest", "memory-lifecycle", "memory-literary-analysis", "memory-metadata-search", "memory-notes", "memory-okf",
  "memory-onboarding", "memory-quest", "memory-reflect", "memory-research", "memory-schema", "memory-tasks",
];

// Earlier releases kept Basic Memory running from login. Its service, files and port go before Hindsight starts.
function removeBasicMemoryService() {
  if (windows) {
    const bin = deps.capture("uv", ["tool", "dir", "--bin"], { quiet: true });
    const tools = deps.capture("uv", ["tool", "dir"], { quiet: true });
    deps.powershell(`${windowsStopScript(join(bin, "basic-memory.exe"), join(tools, "basic-memory"))}
if (Get-ScheduledTask -TaskName ${psLiteral(windowsTaskName)} -ErrorAction SilentlyContinue) {
  Unregister-ScheduledTask -TaskName ${psLiteral(windowsTaskName)} -Confirm:$false
}
`);
  } else if (process.platform === "darwin") {
    const target = `gui/${userInfo().uid}/${launchAgentLabel}`;
    if (deps.succeeds("launchctl", ["print", target])) deps.run("launchctl", ["bootout", target]);
    rmSync(join(homedir(), "Library", "LaunchAgents", `${launchAgentLabel}.plist`), { force: true });
  } else if (process.platform === "linux" && deps.which("systemctl")) {
    const unit = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "systemd", "user", systemdUnitName);
    if (deps.succeeds("systemctl", ["--user", "cat", systemdUnitName])) {
      deps.run("systemctl", ["--user", "disable", "--now", systemdUnitName]);
    }
    if (existsSync(unit)) {
      rmSync(unit, { force: true });
      deps.run("systemctl", ["--user", "daemon-reload"]);
    }
  }
  for (const name of ["memory-proxy.py", "memory-service.mjs"]) rmSync(join(memoryHome(), name), { force: true });
}

// A running Hindsight server holds its port and, on Windows, a lock on its own executable.
function stopHindsight() {
  const launcher = join(memoryHome(), "memory-launcher.mjs");
  if (existsSync(launcher) && existsSync(join(memoryHome(), "launcher.json"))) deps.run(process.execPath, [launcher, "stop"]);
}

const portOpen = (port) => new Promise((resolve) => {
  const socket = createConnection({ host: "127.0.0.1", port, timeout: 1000 });
  const done = (open) => { socket.destroy(); resolve(open); };
  socket.once("connect", () => done(true));
  socket.once("timeout", () => done(false));
  socket.once("error", () => done(false));
});

async function waitUntilStopped(ports) {
  const deadline = Date.now() + 15_000;
  for (const port of ports) {
    while (await deps.portOpen(port)) {
      if (Date.now() >= deadline) fail(`Memory port ${port} is in use. Stop that listener or pass another port.`);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}

function writePrivate(path, text) {
  if (!existsSync(path)) writeFileSync(path, "", { mode: 0o600, flag: "wx" });
  if (windows) {
    const literal = path.replaceAll("'", "''");
    deps.powershell(`$ErrorActionPreference = 'Stop'; $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User; ` +
      `$acl = New-Object System.Security.AccessControl.FileSecurity; $acl.SetOwner($sid); ` +
      `$acl.SetAccessRuleProtection($true, $false); ` +
      `$acl.AddAccessRule((New-Object System.Security.AccessControl.FileSystemAccessRule($sid, 'FullControl', 'Allow'))); ` +
      `[System.IO.File]::SetAccessControl('${literal}', $acl)`);
  } else chmodSync(path, 0o600);
  writeFileSync(path, text);
}

const autoMarker = "# cohortex: model chosen by the installer";
const parseEnv = (text) => Object.fromEntries(text.split(/\r?\n/)
  .map((line) => /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line)).filter(Boolean).map(([, key, value]) => [key, value]));

// The memory model is a setting tied to no host. HINDSIGHT_API_LLM_* values in the environment, or ones a person put in
// the memory .env, win. Otherwise a Copilot sign-in comes first (no API key needed), then the first API key found,
// then a Codex or Cursor sign-in.
export function chooseModel(env = process.env, home = homedir(), existing = "", present = existsSync, onPath = which) {
  const explicit = Object.fromEntries(Object.entries(env).filter(([key]) => key.startsWith("HINDSIGHT_API_LLM_")));
  if (explicit.HINDSIGHT_API_LLM_PROVIDER) return { values: explicit, auto: false };
  const kept = Object.fromEntries(Object.entries(parseEnv(existing)).filter(([key]) => key.startsWith("HINDSIGHT_API_LLM_")));
  if (kept.HINDSIGHT_API_LLM_PROVIDER && !existing.includes(autoMarker)) return { values: kept, auto: false };
  const chosen = (provider, extra = {}) => ({ values: { HINDSIGHT_API_LLM_PROVIDER: provider, ...extra }, auto: true });
  if (["COPILOT_GITHUB_TOKEN", "GH_TOKEN", "GITHUB_TOKEN"].some((name) => env[name]) || present(join(home, ".copilot", "config.json"))) {
    return chosen("github-copilot", { HINDSIGHT_API_LLM_MODEL: copilotModel(pins.memoryModel) });
  }
  if (env.ANTHROPIC_API_KEY) return chosen("anthropic", { HINDSIGHT_API_LLM_API_KEY: env.ANTHROPIC_API_KEY, HINDSIGHT_API_LLM_MODEL: pins.memoryModel });
  if (env.OPENAI_API_KEY) return chosen("openai", { HINDSIGHT_API_LLM_API_KEY: env.OPENAI_API_KEY });
  const gemini = env.GEMINI_API_KEY || env.GOOGLE_API_KEY;
  if (gemini) return chosen("gemini", { HINDSIGHT_API_LLM_API_KEY: gemini });
  if (env.GROQ_API_KEY) return chosen("groq", { HINDSIGHT_API_LLM_API_KEY: env.GROQ_API_KEY });
  if (present(join(env.CODEX_HOME || join(home, ".codex"), "auth.json"))) return chosen("openai-codex");
  if (onPath("cursor-agent") || onPath("agent")) return chosen("cursor", env.CURSOR_API_KEY ? { HINDSIGHT_API_LLM_API_KEY: env.CURSOR_API_KEY } : {});
  fail("Hindsight memory needs a model. Set ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY or GROQ_API_KEY, " +
    "sign in to Copilot CLI, Codex or Cursor, or set HINDSIGHT_API_LLM_PROVIDER, then rerun.");
}

const embeddedDatabase = "pg0://cohortex?shared_buffers=16MB&work_mem=1MB";
const existingEnv = (home = homedir()) => {
  const path = join(memoryHome(home), ".env");
  return existsSync(path) ? readFileSync(path, "utf8") : "";
};

// An install keeps the store its memory .env names, so an ambient variable cannot strand existing memory; a kept
// embedded store takes the current embedded settings. HINDSIGHT_API_DATABASE_URL in the environment picks the store
// only for a first install.
export function chooseDatabase(env = process.env, existing = "") {
  const kept = parseEnv(existing).HINDSIGHT_API_DATABASE_URL;
  if (kept) return kept.startsWith("pg0://") ? embeddedDatabase : kept;
  return env.HINDSIGHT_API_DATABASE_URL || embeddedDatabase;
}

// The embedded PostgreSQL for Windows links the Visual C++ runtime (vcruntime140, vcruntime140_1 and msvcp140 through
// its ICU libraries), which Windows does not ship. Without it initdb fails with no useful message.
const vcRuntimeDlls = ["vcruntime140.dll", "vcruntime140_1.dll", "msvcp140.dll"];
export function requireWindowsRuntime(database, platform = process.platform, env = process.env, present = existsSync,
  arch = process.arch) {
  if (platform !== "win32" || !database.startsWith("pg0://")) return;
  // 32-bit Node on 64-bit Windows sees SysWOW64 through System32; Sysnative is the real System32.
  const native = arch === "ia32" && env.PROCESSOR_ARCHITEW6432 ? "Sysnative" : "System32";
  const system32 = join(env.SystemRoot || env.windir || "C:\\Windows", native);
  const missing = vcRuntimeDlls.filter((dll) => !present(join(system32, dll)));
  if (missing.length) {
    fail(`Hindsight memory's embedded database needs the Microsoft Visual C++ 2015-2022 Redistributable (x64), ` +
      `which is missing (${missing.join(", ")}). Install it from https://aka.ms/vs/17/release/vc_redist.x64.exe, ` +
      "or use an external PostgreSQL: on an existing install, set HINDSIGHT_API_DATABASE_URL in " +
      `${join(memoryHome(), ".env")}; on a first install, export HINDSIGHT_API_DATABASE_URL. Then rerun.`);
  }
}

// The measured lightweight configuration. The engine reads this .env from its working directory.
export function memoryEnvironment(port, model, database = embeddedDatabase, existing = "", env = process.env) {
  const settings = {
    HINDSIGHT_API_HOST: "127.0.0.1",
    HINDSIGHT_API_PORT: String(port),
    HINDSIGHT_API_WORKERS: "1",
    HINDSIGHT_API_WORKER_ENABLED: "true",
    // A hostname-derived worker id strands tasks left in processing when the hostname changes.
    HINDSIGHT_API_WORKER_ID: "cohortex-local",
    HINDSIGHT_API_LOG_LEVEL: "warning",
    HINDSIGHT_API_DATABASE_URL: database,
    HINDSIGHT_API_DB_POOL_MIN_SIZE: "1",
    HINDSIGHT_API_DB_POOL_MAX_SIZE: "5",
    HINDSIGHT_API_READ_DB_POOL_MIN_SIZE: "1",
    HINDSIGHT_API_READ_DB_POOL_MAX_SIZE: "5",
    HINDSIGHT_API_RECALL_MAX_CONCURRENT: "2",
    // Topic distill, reconcile and merge calls all count as retain calls. They are remote model requests that
    // use little local memory, and at 2 the sessions ending together queue behind each other.
    HINDSIGHT_API_RETAIN_LLM_MAX_CONCURRENT: "8",
    // Writes are stored as chunks with no LLM call, so they are searchable within about a second. The extension's
    // tidy pass re-extracts documents unchanged for 10 minutes with the LLM, one at a time and only while no save is
    // queued, under each bank's "tidy" strategy.
    HINDSIGHT_API_RETAIN_EXTRACTION_MODE: "chunks",
    // At most three tasks run at once, which bounds memory under bursts of writes from many sessions; the rest
    // wait in the queue. The tidy pass's single LLM task takes one of these slots.
    HINDSIGHT_API_WORKER_MAX_SLOTS: "3",
    // The engine reserves two slots for consolidation by default, which would leave one slot for retains. Auto
    // consolidation is off, so release that reservation.
    HINDSIGHT_API_WORKER_CONSOLIDATION_RESERVED_SLOTS: "0",
    HINDSIGHT_API_ENABLE_OBSERVATIONS: "false",
    HINDSIGHT_API_ENABLE_AUTO_CONSOLIDATION: "false",
    HINDSIGHT_API_EMBEDDINGS_PROVIDER: "onnx",
    HINDSIGHT_API_EMBEDDINGS_ONNX_MODEL_ID: "Xenova/bge-small-en-v1.5",
    HINDSIGHT_API_EMBEDDINGS_ONNX_FILE: "onnx/model_quantized.onnx",
    HINDSIGHT_API_EMBEDDINGS_ONNX_POOLING: "cls",
    HINDSIGHT_API_EMBEDDINGS_ONNX_DIMENSIONS: "384",
    HINDSIGHT_API_EMBEDDINGS_ONNX_MAX_TOKENS: "512",
    HINDSIGHT_API_EMBEDDINGS_ONNX_BATCH_SIZE: "4",
    HINDSIGHT_API_EMBEDDINGS_ONNX_QUERY_PREFIX: "",
    HINDSIGHT_API_EMBEDDINGS_ONNX_PASSAGE_PREFIX: "",
    HINDSIGHT_API_EMBEDDINGS_LOCAL_MAX_CONCURRENT: "1",
    HINDSIGHT_API_RERANKER_PROVIDER: "rrf",
    HINDSIGHT_API_RETAIN_CHUNK_SIZE: "1500",
  };
  const lines = Object.entries(settings).map(([key, value]) => `${key}=${value}`);
  const disabledDistillBanks = Object.hasOwn(env, "COHORTEX_MEMORY_DISTILL_DISABLED_BANKS")
    ? env.COHORTEX_MEMORY_DISTILL_DISABLED_BANKS
    : parseEnv(existing).COHORTEX_MEMORY_DISTILL_DISABLED_BANKS;
  if (disabledDistillBanks !== undefined) {
    lines.push(`COHORTEX_MEMORY_DISTILL_DISABLED_BANKS=${disabledDistillBanks}`);
  }
  if (model.auto) lines.push(autoMarker);
  lines.push(...Object.entries(model.values).map(([key, value]) => `${key}=${value}`));
  return `${lines.join("\n")}\n`;
}

// The installed engine's catalog of built-in MCP tool names, and the tools Cohortex's MCP extension registers.
const catalogProbe = `import asyncio, json
from fastmcp import FastMCP
from hindsight_api.mcp_tools import _ALL_TOOLS
from cohortex_hindsight import CohortexMcpExtension
mcp = FastMCP("catalog")
CohortexMcpExtension({}).register_tools(mcp, None)
print(json.dumps({"builtIns": sorted(_ALL_TOOLS), "extension": sorted(t.name for t in asyncio.run(mcp.list_tools()))}))`;

function engineMcpTools() {
  const tool = pins.hindsight.split(/[[=<>]/)[0];
  const python = join(deps.capture("uv", ["tool", "dir"], { quiet: true }), tool, ...(windows ? ["Scripts", "python.exe"] : ["bin", "python"]));
  const env = { ...process.env, PYTHONPATH: [join(packageRoot, "lib"), process.env.PYTHONPATH].filter(Boolean).join(windows ? ";" : ":") };
  return JSON.parse(deps.capture(python, ["-c", catalogProbe], { quiet: true, silent: true, env }));
}

// Sessions call the built-in Hindsight MCP tools that the shipped agents, rules and skills name in backticks, so those
// names, matched against the engine's catalog, define the built-in surface. The engine also hides every tool, extension
// tools included, that the allowlist omits, so Cohortex's own MCP tools are always added. The server refuses bank deletion
// and clearing for every agent, so those tools stay off the allowlist even where the Markdown names them.
const refusedTools = ["delete_bank", "clear_memories"];
export function referencedMcpTools({ builtIns, extension }, root = packageRoot) {
  const known = new Set(builtIns.filter((name) => !refusedTools.includes(name)));
  const names = new Set(extension);
  for (const path of shippedMarkdown(root)) {
    for (const [, name] of readFileSync(path, "utf8").matchAll(/`([a-z][a-z0-9_]*)`/g)) {
      if (known.has(name)) names.add(name);
    }
  }
  return [...names].sort();
}

export function installMemoryRuntime(options, command, home = homedir()) {
  const target = memoryHome(home);
  mkdirSync(target, { recursive: true });
  for (const name of ["cohortex_hindsight.py", "memory-launcher.mjs", "banks.json"]) {
    copyFileSync(join(packageRoot, "lib", name), join(target, name));
  }
  writeFileSync(join(target, "launcher.json"), `${JSON.stringify({
    command, port: options.memoryPort, mcpTools: referencedMcpTools(engineMcpTools()),
  }, null, 2)}\n`);
  const existing = existingEnv(home);
  writePrivate(join(target, ".env"), memoryEnvironment(options.memoryPort, chooseModel(process.env, home, existing),
    chooseDatabase(process.env, existing), existing));
  return join(target, "memory-launcher.mjs");
}

const initialize = JSON.stringify({
  jsonrpc: "2.0", id: 1, method: "initialize",
  params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "cohortex-installer", version: "1" } },
});

// The server is ready when its MCP endpoint lists the tools sessions use.
async function waitUntilReady(port) {
  const deadline = Date.now() + 600_000;
  const base = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
  while (Date.now() < deadline) {
    let headers;
    try {
      const response = await deps.fetch(endpoint(port), { method: "POST", body: initialize, headers: base, signal: AbortSignal.timeout(2000) });
      const session = response.headers.get("mcp-session-id");
      if (response.ok && session) {
        headers = { ...base, "mcp-session-id": session, "MCP-Protocol-Version": "2025-03-26" };
        await deps.fetch(endpoint(port), {
          method: "POST", headers, signal: AbortSignal.timeout(2000),
          body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
        });
        const tools = await deps.fetch(endpoint(port), {
          method: "POST", headers, signal: AbortSignal.timeout(5000),
          body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }),
        });
        const listed = await tools.text();
        if (tools.ok && ["retain", "recall", "latest_checkpoint_document"].every((name) => listed.includes(`"name":"${name}"`) ||
          new RegExp(`"name"\\s*:\\s*"${name}"`).test(listed))) return;
      }
    } catch { /* not listening yet */ }
    finally {
      if (headers) {
        try { await deps.fetch(endpoint(port), { method: "DELETE", headers, signal: AbortSignal.timeout(2000) }); }
        catch { /* the probe session may already be gone */ }
      }
    }
    await deps.delay(1000);
  }
  fail(`Hindsight did not become ready at 127.0.0.1:${port}. See ~/.cohortex/memory/server.log.`);
}

// Every host reaches the one server over HTTP. A hooked host's start hook starts it when it is down; any other host
// uses it while a hooked session or `memory-launcher.mjs start` has it running.
async function register(options, runAddMcp, detect) {
  const { agents, detectGlobalAgents } = await import("add-mcp");
  const targets = [];
  const stdioOnly = [];
  for (const agent of await (detect ?? detectGlobalAgents)()) {
    if ((agents[agent]?.supportedTransports ?? []).includes("http")) targets.push("-a", agent);
    else {
      stdioOnly.push("-a", agent);
      console.warn(`Skipping ${agents[agent]?.displayName ?? agent}: no HTTP MCP support.`);
    }
  }
  runAddMcp(["remove", "basic-memory", "-g", "-y"]);
  // Earlier releases gave stdio-only hosts a bridge mode the launcher no longer has.
  if (stdioOnly.length) runAddMcp(["remove", "hindsight", "-g", "-y", ...stdioOnly]);
  if (targets.length) runAddMcp([endpoint(options.memoryPort), "-t", "http", "-g", "-y", "-n", "hindsight", ...targets]);
  else console.warn("Warning: no supported MCP client was detected. hindsight was not registered.");
  const unhooked = targets.filter((value, index) => index % 2 && !hookedHosts[value]);
  if (unhooked.length) {
    console.warn(`No memory hooks for ${unhooked.map((agent) => agents[agent]?.displayName ?? agent).join(", ")}: ` +
      "memory works there while the server runs. Start it with the launcher's start command.");
  }
}

// Each hook runs the launcher with Node from PATH, so it keeps working after Node is reinstalled or upgraded.
const nodeCommand = (launcher, event, host, readside = true) =>
  `node "${launcher.replace(/\\/g, "/")}" hook ${event} ${host}${event === "start" && !readside ? " false" : ""}`;
const ours = (hook) => (typeof hook?.command === "string" && hook.command.includes("memory-launcher.mjs")) ||
  (Array.isArray(hook?.args) && hook.args.some((arg) => String(arg).includes("memory-launcher.mjs"))) ||
  (hook?.type === "http" && typeof hook.url === "string" && /^http:\/\/127\.0\.0\.1:\d+\/ext\//.test(hook.url));

// Claude-style hosts: events hold matcher groups, each with a list of command hooks. Earlier Cohortex memory groups are
// replaced and every other group is kept. `wrapped` hosts keep the events under a top-level "hooks" key.
function mergeHooks(path, events, wrapped) {
  let text = existsSync(path) ? readFileSync(path, "utf8") : "{}\n";
  const errors = [];
  const value = parse(text, errors, { allowTrailingComma: true });
  if (errors.length || value === null || typeof value !== "object" || Array.isArray(value)) fail(`Invalid assistant configuration: ${path}`);
  const current = wrapped ? value.hooks ?? {} : value;
  for (const [name, groups] of Object.entries(events)) {
    const existing = current[name] ?? [];
    if (!Array.isArray(existing)) fail(`Invalid hooks.${name} in ${path}`);
    const kept = existing.filter((group) => !group?.hooks?.some?.(ours));
    text = applyEdits(text, modify(text, wrapped ? ["hooks", name] : [name], [...kept, ...groups],
      { formattingOptions: { insertSpaces: true, tabSize: 2 } }));
  }
  writeFileSync(path, text);
}

// Hook events per host: session start (recall and start the server), each prompt (activity), the agent's stop and the
// session end (save the transcript), and the shell guard before a shell tool runs. Timeouts are in each host's unit.
const claudeStyle = (launcher, host, shell, endTimeout, readside) => {
  const group = (event, timeout, matcher) => ({ ...(matcher ? { matcher } : {}), hooks: [{
    type: "command", command: nodeCommand(launcher, event, host, readside), timeout,
    ...(host === "codex" ? { commandWindows: nodeCommand(launcher, event, host, readside) } : {}),
  }] });
  return {
    SessionStart: [group("start", 15)], UserPromptSubmit: [group("prompt", 15)], PreToolUse: [group("guard", 10, shell)],
    Stop: [group("stop", 30)], SessionEnd: [group("end", endTimeout)],
  };
};

// Writes hooks for each supported host whose configuration folder exists. Copilot CLI reads every JSON file in its hooks
// folder, so Cohortex owns one file there and runs Node without a shell, which keeps Copilot as the hook's parent.
export function registerMemoryHooks(launcher, port, { home = homedir(), env = process.env, readside = true } = {}) {
  const written = [];
  const copilot = env.COPILOT_HOME || join(home, ".copilot");
  if (existsSync(copilot)) {
    const entry = (event, timeoutSec, matcher) => ({
      type: "command", exec: "node",
      args: [launcher, "hook", event, "copilot", ...(event === "start" && !readside ? ["false"] : [])],
      timeoutSec, ...(matcher ? { matcher } : {}),
    });
    const hooks = {
      sessionStart: [entry("start", 15)], userPromptSubmitted: [entry("prompt", 15)],
      preToolUse: [entry("guard", 10, "bash|powershell")], agentStop: [entry("stop", 30)], sessionEnd: [entry("end", 30)],
    };
    mkdirSync(join(copilot, "hooks"), { recursive: true });
    writeFileSync(join(copilot, "hooks", "cohortex-memory.json"), `${JSON.stringify({ version: 1, hooks }, null, 2)}\n`);
    written.push("Copilot CLI");
  }
  if (existsSync(join(home, ".claude"))) {
    mergeHooks(join(home, ".claude", "settings.json"), claudeStyle(launcher, "claude", "Bash", 30, readside), true);
    written.push("Claude Code");
  }
  const codex = env.CODEX_HOME || join(home, ".codex");
  if (existsSync(codex)) {
    // Codex allows a session end hook at most 3 seconds, and runs a hook only after the user trusts it in /hooks.
    mergeHooks(join(codex, "hooks.json"), claudeStyle(launcher, "codex", "Bash", 3, readside), true);
    written.push("Codex (trust the hooks in /hooks)");
  }
  if (existsSync(join(home, ".factory"))) {
    mergeHooks(join(home, ".factory", "hooks.json"), claudeStyle(launcher, "droid", "Execute", 30, readside), false);
    written.push("Droid");
  }
  if (existsSync(join(home, ".gemini"))) {
    // Gemini CLI timeouts are in milliseconds.
    const group = (event, timeout, matcher) => ({ ...(matcher ? { matcher } : {}), hooks: [{
      type: "command", command: nodeCommand(launcher, event, "gemini", readside), timeout,
    }] });
    mergeHooks(join(home, ".gemini", "settings.json"), {
      SessionStart: [group("start", 15000)], BeforeAgent: [group("prompt", 15000)],
      BeforeTool: [group("guard", 10000, "run_shell_command")], AfterAgent: [group("stop", 30000)], SessionEnd: [group("end", 30000)],
    }, true);
    written.push("Gemini CLI");
  }
  if (written.length) console.log(`Memory hooks: ${written.join(", ")}.`);
}
// Basic Memory's upstream skills were installed from its repository. The lock names them; the list covers a missing lock.
function removeUpstreamSkills(runSkills) {
  let names = [];
  try {
    const lock = JSON.parse(readFileSync(skillLockPath(), "utf8"));
    names = Object.entries(lock?.skills ?? {})
      .filter(([, entry]) => entry?.source === upstreamSkillSource || entry?.sourceUrl === `https://github.com/${upstreamSkillSource}.git`)
      .map(([name]) => name);
  } catch { /* no lock */ }
  if (!names.length) names = upstreamSkills.filter((name) => existsSync(join(homedir(), ".agents", "skills", name, "SKILL.md")));
  if (names.length) runSkills(["remove", "--global", ...names, "-y"], { env: { ...process.env, DISABLE_TELEMETRY: "1" } });
}

export function refreshMemoryReadSide(home = homedir(), enabled = true) {
  const block = enabled
    ? readFileSync(join(packageRoot, "agents", "context", "memory-manager-read-side.md"), "utf8").trimEnd()
    : "";
  for (const path of [
    join(home, ".copilot", "copilot-instructions.md"),
    join(home, ".copilot", "instructions", "cohortex-memory.instructions.md"),
    join(home, ".claude", "CLAUDE.md"),
    join(home, ".claude", "rules", "cohortex-memory.md"),
    join(home, ".codeium", "windsurf", "memories", "global_rules.md"),
  ]) {
    if (!existsSync(path)) continue;
    const text = readFileSync(path, "utf8");
    const start = text.indexOf(readSideStart);
    const end = text.indexOf(readSideEnd);
    if (start < 0 && end < 0) continue;
    if (start < 0 || end < start || text.indexOf(readSideStart, start + 1) >= 0) fail(`Invalid managed memory block in ${path}.`);
    writeFileSync(path, text.slice(0, start) + block + text.slice(end + readSideEnd.length));
    console.log(`${enabled ? "+" : "-"} managed memory block: ${path}`);
  }
  // Windsurf has one global rules file that rulesync would replace, so the block is added to it in place.
  const windsurf = join(home, ".codeium", "windsurf");
  if (!existsSync(windsurf)) return;
  const path = join(windsurf, "memories", "global_rules.md");
  const text = existsSync(path) ? readFileSync(path, "utf8") : "";
  if (text.includes(readSideStart)) return;
  mkdirSync(join(windsurf, "memories"), { recursive: true });
  writeFileSync(path, `${text.trimEnd() ? `${text.trimEnd()}\n\n` : ""}${block}\n`);
  console.log(`+ managed memory block: ${path}`);
}

// Copilot CLI entries a person added under another name for the old Basic Memory ports now point at Hindsight.
export function retargetMemoryAliases(options, copilotHome = process.env.COPILOT_HOME || join(homedir(), ".copilot")) {
  const path = join(copilotHome, "mcp-config.json");
  if (!existsSync(path)) return;
  const config = JSON.parse(readFileSync(path, "utf8"));
  const oldUrls = oldPorts.flatMap((port) => [endpoint(port), `http://localhost:${port}/mcp`]).flatMap((url) => [url, `${url}/`]);
  let changed = false;
  for (const [name, server] of Object.entries(config.mcpServers || {})) {
    if (!server || typeof server.url !== "string" || !oldUrls.includes(server.url)) continue;
    server.url = endpoint(options.memoryPort);
    changed = true;
    console.log(`+ Hindsight URL for existing registration: ${name}`);
  }
  if (changed) writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
}

// Hindsight, its hooks and MCP registration. The server starts on demand and stops when idle, so nothing runs at login.
// Hosts are registered only after a trial start answers, so a bad model or install leaves no dangling registration.
export async function installMemory(options, { runSkills, runAddMcp }) {
  if (!deps.which("uv")) fail("Missing prerequisite: uv. Rerun npx cohortex to install the supporting tools.");
  requireWindowsRuntime(chooseDatabase(process.env, existingEnv()));
  deps.removeBasicMemoryService();
  deps.stopHindsight();
  await deps.waitUntilStopped([...new Set([options.memoryPort, ...oldPorts])]);
  deps.uvToolInstall(pins.hindsight);
  deps.uvToolPath();
  const command = deps.which("hindsight-api") || fail("hindsight-api is not on PATH after installation.");
  const launcher = deps.installMemoryRuntime(options, command);
  deps.run(process.execPath, [launcher, "start"]);
  try {
    await deps.waitUntilReady(options.memoryPort);
  } finally {
    deps.run(process.execPath, [launcher, "stop"]);
  }
  if (options.skills) deps.removeUpstreamSkills(runSkills);
  await deps.register(options, runAddMcp);
  deps.registerMemoryHooks(launcher, options.memoryPort, { readside: options.readside !== false });
  if (options.readside !== false) deps.refreshMemoryReadSide();
  deps.retargetMemoryAliases(options);
}

// Replaceable in tests so the command sequence can be checked without touching the system.
export const deps = {
  run, capture, succeeds, which, powershell, fetch: (...args) => fetch(...args),
  delay: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  portOpen, waitUntilStopped, waitUntilReady, removeBasicMemoryService, stopHindsight,
  uvToolInstall, uvToolPath, installMemoryRuntime, register, registerMemoryHooks, removeUpstreamSkills,
  refreshMemoryReadSide, retargetMemoryAliases,
};
