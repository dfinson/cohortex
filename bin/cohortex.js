#!/usr/bin/env node
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { discoverAgents, packageRoot } from "../lib/content.js";
import { dashboardPresent, includesDashboard, includesMemorySkill, includesReadSide, installFactoryCheck, publish, registerLaneTools, registerStopHook, removeDashboard, removeFactoryCheck } from "../lib/publish.js";
import { dashboardAction, includesCodeburn, parseArgs, usage } from "../lib/options.js";
import { InstallError, runPackage } from "../lib/run.js";

const manifest = JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8"));

function printPlan(options) {
  const on = (value) => (value ? "yes" : "no");
  console.log(`Cohortex ${manifest.version}: install`);
  const codeburn = includesCodeburn(options) ? "yes" : options.dashboardAction === "remove" ? "kept, not updated" : "no";
  console.log(`Tools: system packages=yes playwright=yes hyperframes=yes demo=yes codeburn=${codeburn} external skills=yes`);
  console.log("Package installation can request elevation.");
  console.log(`Agents: ${options.agents.join(", ")}`);
  console.log(`Skills: all bundled skills${includesMemorySkill(options) ? "" : " except cohortex-memory-capture"}.`);
  console.log(`Memory read-side rule: ${on(includesReadSide(options))}.`);
  console.log("PR description rule: yes.");
  if (options.agents.includes("factory")) console.log("Factory turn-end check: yes. A run that reports done over a failing or pending relevant check is refused once.");
  const dashboard = {
    install: "install, with its lane tools MCP server, stop hook and CodeBurn",
    keep: "already installed, updated in place (pass --no-dashboard to remove it)",
    remove: "remove the program, lane tools MCP server and stop hook; keep Foreman's settings, lane history and CodeBurn",
    none: options.agents.includes("foreman") ? "no (pass --dashboard to add it)" : "no",
  }[options.dashboardAction];
  console.log(`Foreman dashboard: ${dashboard}.`);
  console.log(`Hindsight memory: local server port=${options.memoryPort}, starts on demand, stops when idle. Memory hooks for Copilot CLI, Claude Code, Codex, Gemini CLI and Droid; other hosts connect over HTTP while the server runs. Basic Memory service, registration and skills are removed.`);
  if (options.experience) console.log("Interactive Presentation: pinned experience toolkit.");
  console.log("Agent, skill and memory files go to your home directory and global agent configuration. No repository files are changed.");
}

async function approved(options) {
  if (options.yes) return true;
  if (!process.stdin.isTTY) throw new InstallError("Review --dry-run, then pass --yes for noninteractive installation.");
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^(y|yes)$/i.test((await prompt.question("Install the displayed components? [y/N]: ")).trim());
  } finally {
    prompt.close();
  }
}

async function main() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 20)) throw new InstallError(`Node.js 22.20+ is required. Found ${process.versions.node}.`);
  const allAgents = [...discoverAgents().keys()];
  const options = parseArgs(process.argv.slice(2), allAgents);
  if (options.help) return console.log(usage);
  if (options.version) return console.log(manifest.version);
  if (options.list) return console.log(allAgents.join("\n"));
  options.dashboardAction = dashboardAction(options, dashboardPresent(homedir()));
  printPlan(options);
  if (options.dryRun) return console.log("Dry run. Nothing was downloaded or written.");
  if (!(await approved(options))) return console.log("Cancelled.");

  const runSkills = (args, runOptions) => runPackage("skills", args, runOptions);
  const runAddMcp = (args) => runPackage("add-mcp", args);
  const temporary = mkdtempSync(join(tmpdir(), "cohortex-"));
  try {
    await (await import("../lib/tools.js")).installTools(options, temporary);
    publish(options, temporary);
    if (includesDashboard(options)) {
      await registerLaneTools(runAddMcp);
      registerStopHook();
    } else if (options.dashboardAction === "remove") {
      await removeDashboard();
    }
    if (options.agents.includes("factory")) installFactoryCheck();
    else removeFactoryCheck();
    const memory = await import("../lib/memory.js");
    if (options.readside === false) memory.refreshMemoryReadSide(undefined, false);
    await memory.installMemory(options, { runSkills, runAddMcp });
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
  console.log("Installed Cohortex. Restart your terminal and assistant.");
}

main().catch((error) => {
  console.error(`Installation incomplete: ${error instanceof InstallError ? error.message : error.stack}`);
  process.exitCode = 1;
});
