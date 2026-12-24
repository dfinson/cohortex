import { chmodSync, copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { dump, load } from "js-yaml";
import { applyEdits, modify, parse } from "jsonc-parser";
import { ruleTargets } from "./pins.js";
import { claudeRulesRoot, packageRoot, readSideEnd, readSideStart, stageRulesync } from "./content.js";
import { runPackage } from "./run.js";

export const includesMemorySkill = (options) => options.agents.includes("memory-manager") && options.memory;
export const includesReadSide = (options) => options.readside !== false;
export const includesDashboard = (options) => ["install", "keep"].includes(options.dashboardAction);
export const dashboardPresent = (home = homedir()) => existsSync(join(home, ".cohortex", "foreman-dashboard", "server.mjs"));

// These registries are rebuilt by Rulesync rather than merged with unselected entries.
function preserveRegistrations(home) {
  const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  const read = (path, yaml) => {
    const text = readFileSync(path, "utf8");
    const errors = [];
    const value = yaml ? (load(text) ?? {}) : parse(text, errors, { allowTrailingComma: true });
    if (errors.length || !object(value)) throw new Error(`Invalid assistant configuration: ${path}`);
    return { text, value };
  };
  const pool = join(home, ".config", "poolside", "settings.yaml");
  const before = [];
  if (existsSync(pool)) {
    const { value } = read(pool, true);
    if (value.subagents !== undefined && !object(value.subagents)) throw new Error(`Invalid subagents in ${pool}`);
    const agents = value.subagents?.agents;
    if (agents !== undefined && !object(agents)) throw new Error(`Invalid subagents.agents in ${pool}`);
    if (agents) before.push({ path: pool, yaml: true, entries: agents });
  }
  for (const tool of ["opencode", "mimocode"]) {
    for (const extension of ["json", "jsonc"]) {
      const path = join(home, ".config", tool, `${tool}.${extension}`);
      if (!existsSync(path)) continue;
      const { value } = read(path, false);
      if (value.instructions !== undefined &&
          (!Array.isArray(value.instructions) || value.instructions.some((item) => typeof item !== "string"))) {
        throw new Error(`Invalid instructions in ${path}`);
      }
      if (value.instructions) before.push({ path, yaml: false, entries: value.instructions });
    }
  }
  return () => {
    for (const { path, yaml, entries } of before) {
      const { text, value } = read(path, yaml);
      if (yaml) {
        value.subagents ??= {};
        value.subagents.agents = { ...entries, ...value.subagents.agents };
        writeFileSync(path, dump(value, { lineWidth: -1, noRefs: true }));
      } else {
        const instructions = [...entries, ...(value.instructions ?? []).filter((entry) => !entries.includes(entry))];
        writeFileSync(path, applyEdits(text, modify(text, ["instructions"], instructions,
          { formattingOptions: { insertSpaces: true, tabSize: 2 } })));
      }
    }
  };
}

const readSideRuleOutputs = [
  [".augment", "rules", "cohortex-memory.md"],
  [".bob", "rules", "cohortex-memory.md"],
  [".claude", "rules", "cohortex-memory.md"],
  [".codebuddy", "rules", "cohortex-memory.md"],
  [".config", "mimocode", "memories", "cohortex-memory.md"],
  [".config", "opencode", "memories", "cohortex-memory.md"],
  [".copilot", "instructions", "cohortex-memory.instructions.md"],
  [".devin", "rules", "cohortex-memory.md"],
  [".firebender", "rules", "cohortex-memory.mdc"],
  [".gemini", "config", "rules", "cohortex-memory.md"],
  [".grok", "rules", "cohortex-memory.md"],
  [".kilo", "rules", "cohortex-memory.md"],
  [".kiro", "steering", "cohortex-memory.md"],
  [".omp", "agent", "rules", "cohortex-memory.md"],
  [".qoder", "rules", "cohortex-memory.md"],
  [".qwen", "rules", "cohortex-memory.md"],
  [".roo", "rules", "cohortex-memory.md"],
  [".tabnine", "guidelines", "cohortex-memory.md"],
  ["Documents", "Cline", "Rules", "cohortex-memory.md"],
];

function removePublishedReadSideRules(home) {
  for (const parts of readSideRuleOutputs) {
    const path = join(home, ...parts);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat) continue;
    if (!stat.isFile()) throw new Error(`Managed memory rule is not a regular file: ${path}`);
    const text = readFileSync(path, "utf8");
    const start = text.indexOf(readSideStart);
    const end = text.indexOf(readSideEnd);
    if (start < 0 && end < 0) continue;
    if (start < 0 || end < start ||
        text.indexOf(readSideStart, start + 1) >= 0 ||
        text.indexOf(readSideEnd, end + 1) >= 0) {
      throw new Error(`Invalid managed memory rule in ${path}.`);
    }
    const remaining = text.slice(0, start) + text.slice(end + readSideEnd.length);
    if (!remaining.trim()) rmSync(path);
    else writeFileSync(path, remaining);
  }
}

// Copies Foreman's dashboard, its lane tools and a default settings file. The installed folder ends up holding exactly
// the shipped files, so a page file an older version left behind is never served. Removal is removeDashboard's job.
export function installDashboard(home = homedir(), root = packageRoot) {
  const source = join(root, "dashboard");
  const target = join(home, ".cohortex", "foreman-dashboard");
  mkdirSync(target, { recursive: true });
  // Every top-level module: the server, collector, settings, store, lane tools and the phone listener when present.
  const modules = readdirSync(source).filter((name) => name.endsWith(".mjs"));
  const folders = ["providers", "public"];
  const shipped = new Set([...modules, ...folders, "version.json"]);
  for (const entry of readdirSync(target)) if (!shipped.has(entry)) rmSync(join(target, entry), { recursive: true, force: true });
  for (const file of modules) copyFileSync(join(source, file), join(target, file));
  for (const folder of folders) {
    rmSync(join(target, folder), { recursive: true, force: true });
    cpSync(join(source, folder), join(target, folder), { recursive: true });
  }
  const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  writeFileSync(join(target, "version.json"), `${JSON.stringify({ version }, null, 2)}\n`);
  const state = join(home, ".cohortex", "foreman");
  mkdirSync(state, { recursive: true, mode: 0o700 });
  try { chmodSync(state, 0o700); } catch {}
  const settings = join(state, "settings.json");
  if (!existsSync(settings)) writeFileSync(settings, `${JSON.stringify({ pollMinutes: 5 }, null, 2)}\n`);
  return join(target, "lane-tools.mjs");
}

// The harnesses Foreman has a launch recipe for. The Copilot app reads Copilot CLI's MCP settings.
export const laneHarnesses = ["github-copilot-cli", "claude-code"];

// Registers the lane tools as one stdio MCP server in each detected lane harness, and nowhere else.
export async function registerLaneTools(runAddMcp, script = join(homedir(), ".cohortex", "foreman-dashboard", "lane-tools.mjs"), detect) {
  const { detectGlobalAgents } = await import("add-mcp");
  const detected = await (detect ?? detectGlobalAgents)();
  const targets = laneHarnesses.filter((agent) => detected.includes(agent)).flatMap((agent) => ["-a", agent]);
  if (!targets.length) return console.warn("Warning: neither Copilot CLI nor Claude Code was detected. foreman-lane-tools was not registered.");
  runAddMcp([process.execPath, "--args", script, "-g", "-y", "-n", "foreman-lane-tools", ...targets]);
}

// Hooks Cohortex registers at user level. Each owns one Copilot CLI hooks file and one Claude Code Stop group,
// found again by the two words its command contains.
export const stopHooks = {
  dashboard: { file: "cohortex-foreman.json", folder: "foreman-dashboard", script: "stop-hook.mjs" },
  factory: { file: "cohortex-factory.json", folder: "factory", script: "turn-end-check.mjs" },
};

function claudeStopGroups(home, hook, add) {
  const path = join(home, ".claude", "settings.json");
  if (!existsSync(add ? join(home, ".claude") : path)) return;
  const text = existsSync(path) ? readFileSync(path, "utf8") : "{}\n";
  const errors = [];
  const value = parse(text, errors, { allowTrailingComma: true });
  if (errors.length || value === null || typeof value !== "object" || Array.isArray(value)) throw new Error(`Invalid assistant configuration: ${path}`);
  const stop = value.hooks?.Stop ?? [];
  if (!Array.isArray(stop)) throw new Error(`Invalid hooks.Stop in ${path}`);
  const ours = (group) => group?.hooks?.some?.((entry) => typeof entry?.command === "string" && entry.command.includes(hook.folder) && entry.command.includes(hook.script));
  if (!add && !stop.some(ours)) return;
  const groups = [...stop.filter((group) => !ours(group)), ...(add ? [{ hooks: [{ type: "command", command: `"${process.execPath}" "${add}"`, timeout: 10 }] }] : [])];
  writeFileSync(path, applyEdits(text, modify(text, ["hooks", "Stop"], groups, { formattingOptions: { insertSpaces: true, tabSize: 2 } })));
}

// Registers a stop hook as a user-level hook in each harness whose home folder exists. Copilot CLI reads every
// JSON file in its hooks folder, so Cohortex owns one file there. Claude Code's settings file is merged in place:
// an earlier Cohortex entry is replaced and every other hook is kept.
export function registerStopHook(home = homedir(), hook = stopHooks.dashboard, env = process.env) {
  const script = join(home, ".cohortex", hook.folder, hook.script);
  const copilot = env.COPILOT_HOME || join(home, ".copilot");
  if (existsSync(copilot)) {
    const hooks = join(copilot, "hooks");
    mkdirSync(hooks, { recursive: true });
    const entry = { type: "command", exec: process.execPath, args: [script], timeoutSec: 10 };
    writeFileSync(join(hooks, hook.file), `${JSON.stringify({ version: 1, hooks: { agentStop: [entry] } }, null, 2)}\n`);
  }
  claudeStopGroups(home, hook, script);
}

export function unregisterStopHook(home = homedir(), hook = stopHooks.dashboard, env = process.env) {
  rmSync(join(env.COPILOT_HOME || join(home, ".copilot"), "hooks", hook.file), { force: true });
  claudeStopGroups(home, hook, null);
}

// Installs Factory's turn-end check and registers it as a stop hook. It needs neither Foreman nor the dashboard.
export function installFactoryCheck(home = homedir(), root = packageRoot, env = process.env) {
  const target = join(home, ".cohortex", "factory");
  mkdirSync(target, { recursive: true });
  copyFileSync(join(root, "factory", "turn-end-check.mjs"), join(target, "turn-end-check.mjs"));
  registerStopHook(home, stopHooks.factory, env);
}

export function removeFactoryCheck(home = homedir(), env = process.env) {
  unregisterStopHook(home, stopHooks.factory, env);
  rmSync(join(home, ".cohortex", "factory", "turn-end-check.mjs"), { force: true });
}

// Opting out of the dashboard: stop a running server, remove the program, its lane connection and its hook, and keep
// Foreman's state folder (settings, lane history) so opting back in resumes where it left off. CodeBurn stays installed.
export async function removeDashboard(home = homedir(), env = process.env) {
  const state = join(home, ".cohortex", "foreman");
  const info = join(state, "dashboard.json");
  if (existsSync(info)) {
    let running = null;
    try {
      running = JSON.parse(readFileSync(info, "utf8"));
      const health = await fetch(new URL("/health", running.url), { signal: AbortSignal.timeout(3000) }).then((response) => response.json());
      if (health?.service !== "cohortex-foreman-dashboard") running = null;
    } catch {
      running = null;
    }
    if (running?.pid) {
      try {
        process.kill(running.pid);
      } catch (error) {
        console.warn(`Warning: the dashboard at ${running.url} (process ${running.pid}) could not be stopped: ${error.message}. Stop that process yourself.`);
      }
    }
    rmSync(info, { force: true });
  }
  rmSync(join(home, ".cohortex", "foreman-dashboard"), { recursive: true, force: true });
  const { removeServer } = await import("add-mcp");
  for (const agent of laneHarnesses) {
    try {
      const result = await removeServer(agent, "foreman-lane-tools");
      if (result && result.success === false) console.warn(`Warning: foreman-lane-tools could not be removed from ${agent}: ${result.error}.`);
    } catch (error) {
      console.warn(`Warning: foreman-lane-tools could not be removed from ${agent}: ${error.message}.`);
    }
  }
  unregisterStopHook(home, stopHooks.dashboard, env);
}

// Publishes selected agents, bundled skills and global rules to every supported harness.
export function publish(options, temporary, root = packageRoot) {
  const source = join(temporary, "rulesync");
  mkdirSync(source, { recursive: true });
  const rules = stageRulesync(source,
    { agents: options.agents, includeMemory: includesMemorySkill(options), readSide: includesReadSide(options) }, root);
  const restore = preserveRegistrations(homedir());
  try {
    runPackage("rulesync", ["generate", "-g", "--input-roots", ".", "-t", "*", "-f", "subagents,skills"], { cwd: source });
    if (rules.length) {
      const targets = ruleTargets.split(",");
      const shared = targets.filter((target) => target !== "claudecode").join(",");
      runPackage("rulesync", ["generate", "-g", "--input-roots", ".", "-t", shared, "-f", "rules"], { cwd: source });
      if (targets.includes("claudecode")) {
        runPackage("rulesync", ["generate", "-g", "--input-roots", claudeRulesRoot, "-t", "claudecode", "-f", "rules"], { cwd: source });
      }
    }
  } finally {
    restore();
  }
  if (!includesReadSide(options)) removePublishedReadSideRules(homedir());
  if (includesDashboard(options)) installDashboard(homedir(), root);
  if (options.agents.includes("spec-master")) {
    const target = join(homedir(), ".cohortex", "spec-review");
    mkdirSync(target, { recursive: true });
    copyFileSync(join(root, "skills", "spec-delivery", "scripts", "review-watcher.mjs"),
      join(target, "review-watcher.mjs"));
  }
}
