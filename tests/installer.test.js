import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { load } from "js-yaml";
import { parse as parseJsonc } from "jsonc-parser";
import { discoverAgents, packageRoot, prDescriptionRule, prRuleStart, readSideRule, skillFiles, stageRulesync, withTargets } from "../lib/content.js";
import { laneHarnesses, publish, registerLaneTools, installDashboard } from "../lib/publish.js";
import { experienceAgent, parseArgs } from "../lib/options.js";
import { dpkgInstalled, externalSkillSources, listedNames, mergeSkillLocks, npmMissing, pendingSkillSources, regString, skillSourceInstalled, skillsAddConcurrent, verifyExperience, windowsPackageIds } from "../lib/tools.js";
import { pins } from "../lib/pins.js";
import { deps, installMemory, retargetMemoryAliases } from "../lib/memory.js";
import { capture, packageBin, quoteForCmd, runBuffered, which } from "../lib/run.js";
import { windowsStopScript } from "../lib/services.js";

const cli = join(packageRoot, "bin", "cohortex.js");
const reviewAgents = ["the-nitcracker", "sparring-partner"];
const temporary = (t) => {
  const directory = mkdtempSync(join(tmpdir(), "cohortex-test-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
};
const environment = (t, values) => {
  const previous = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  Object.assign(process.env, values);
};
const cohortex = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });

test("Windows task stop captures descendants before stopping and does not launch a console", () => {
  const script = windowsStopScript("C:\\Tools\\basic-memory.exe", "C:\\Tools\\basic-memory");
  assert.ok(script.indexOf("$owned +=") < script.indexOf("Stop-ScheduledTask"));
  assert.match(script, /\$current\.CreationDate -eq \$original\.CreationDate/);
  assert.match(script, /Stop-Process -Id \$current\.ProcessId -Force/);
  assert.doesNotMatch(script, /cmd\.exe|taskkill|Start-Process/i);
});

const pythonw = process.env.COHORTEX_TEST_PYTHONW || which("pythonw");

test("Windows command helpers suppress child consoles at process creation", {
  skip: process.platform !== "win32",
}, async () => {
  assert.ok(pythonw, "Windows tests require pythonw on PATH or COHORTEX_TEST_PYTHONW.");
  const python = join(dirname(pythonw), "python.exe");
  const args = ["-c", "import ctypes;print(ctypes.windll.kernel32.GetConsoleWindow())"];
  assert.equal(capture(python, args, { quiet: true }), "0");
  const buffered = await runBuffered(python, args);
  assert.equal(buffered.status, 0, buffered.output);
  assert.equal(buffered.output.trim(), "0");
});

test("agents and skills are discovered from the package", () => {
  const agents = discoverAgents();
  for (const name of [...reviewAgents, "memory-manager", "spec-master", "experiment-director"]) assert.ok(agents.has(name), name);
  const withMemory = skillFiles({ includeMemory: true });
  const withoutMemory = skillFiles({ includeMemory: false });
  assert.ok(withMemory.includes("cohortex-memory-capture/SKILL.md"));
  assert.ok(!withoutMemory.some((path) => path.startsWith("cohortex-memory-capture/")));
  assert.ok(withoutMemory.includes("spec-delivery/references/spec-template.md"));
  assert.ok(withoutMemory.includes("intent-alignment/SKILL.md"));
  for (const path of ["ab-testing/SKILL.md", "comparative-evaluation/SKILL.md", "reasoning-first-writing/SKILL.md",
    "comparative-evaluation/references/protocol-template.md"]) {
    assert.ok(withoutMemory.includes(path), path);
  }
  assert.ok(!withMemory.some((path) => /__pycache__|\.pyc$/.test(path)));
});

test("frontmatter gains rulesync targets", () => {
  assert.equal(withTargets("---\r\nname: x\r\n---\r\nbody\r\n", "x"), '---\ntargets: ["*"]\nname: x\n---\nbody\n');
  assert.throws(() => withTargets("name: x", "x"), /No frontmatter/);
  assert.match(readSideRule(), /^---\ntargets: \["\*"\]\nglobs: \["\*\*\/\*"\]\n---\n<!-- memory-manager-read-side-start -->/);
  assert.match(prDescriptionRule(), /^---\ntargets: \["\*"\]\nglobs: \["\*\*\/\*"\]\n---\n<!-- cohortex-pr-description-writing-start -->/);
});

test("options select agents for a complete installation", () => {
  const all = [...discoverAgents().keys()];
  assert.deepEqual(parseArgs(["--agents", reviewAgents.join(",")], all).agents, reviewAgents);
  assert.deepEqual(parseArgs([], all).agents, all);
  assert.equal(parseArgs(["--agents", "sparring-partner"], all).memory, true);
  assert.equal(parseArgs(["--memory-port", "8123"], all).memoryPort, 8123);
  assert.throws(() => parseArgs(["--agents", "sparring-partner", "--agents", "the-nitcracker"], all), /once/);
  assert.throws(() => parseArgs(["--agents", "nope"], all), /Unknown agent/);
  assert.throws(() => parseArgs(["--memory-port", "70000"], all), /port/);
  for (const arg of ["install", "publish", "memory", "tools", "--all", "--review", "--no-dependencies",
    "--no-system-packages", "--no-skills", "--no-readside", "--no-memory", "--no-startup",
    "--no-playwright", "--no-hyperframes", "--no-demo", "--no-dashboard", "--no-codeburn"]) {
    assert.throws(() => parseArgs([arg], all), /Run npx cohortex to install Cohortex/);
  }
  assert.throws(() => parseArgs(["--agents", "-x"], all), /requires a value/);
});

test("interactive presentation selection installs its complete toolkit", () => {
  const all = [...discoverAgents().keys()];
  assert.ok(all.includes(experienceAgent));
  const install = parseArgs(["--agents", experienceAgent], all);
  assert.equal(install.experience, true);
  assert.equal(install.playwright, true);
  assert.equal(parseArgs([], all).experience, true);
  assert.equal(parseArgs(["--agents", reviewAgents.join(",")], all).experience, false);
});

test("experience toolkit verification checks installed versions", (t) => {
  const root = temporary(t);
  const write = (name, version) => {
    mkdirSync(join(root, name), { recursive: true });
    writeFileSync(join(root, name, "package.json"), JSON.stringify({ name, version }));
  };
  write("@scope/pkg", "1.2.3");
  write("plain", "2.0.0");
  verifyExperience(root, ["@scope/pkg@1.2.3", "plain@2.0.0"]);
  assert.throws(() => verifyExperience(root, ["missing@1.0.0"]), /package missing: missing/);
  assert.throws(() => verifyExperience(root, ["plain@2.0.1"]), /expected plain@2\.0\.1, found plain@2\.0\.0/);
  for (const spec of pins.experiencePackages) assert.ok(spec.lastIndexOf("@") > 0, spec);
});

test("global npm installs only missing or differently versioned pins", (t) => {
  const root = temporary(t);
  const write = (name, version) => {
    mkdirSync(join(root, name), { recursive: true });
    writeFileSync(join(root, name, "package.json"), JSON.stringify({ name, version }));
  };
  write("@scope/pkg", "1.2.3");
  write("plain", "2.0.0");
  mkdirSync(join(root, "broken"));
  writeFileSync(join(root, "broken", "package.json"), "{");
  assert.deepEqual(npmMissing(root, ["@scope/pkg@1.2.3", "plain@2.0.1", "absent@1.0.0", "broken@1.0.0"]),
    ["plain@2.0.1", "absent@1.0.0", "broken@1.0.0"]);
  assert.deepEqual(npmMissing(root, ["@scope/pkg@1.2.3", "plain@2.0.0"]), []);
});

test("native package selection skips commands that are already present", () => {
  const probes = (found) => {
    const called = [];
    const present = Object.fromEntries(["python", "git", "gh", "uv", "ffmpeg", "poppler", "code", "office"]
      .map((name) => [name, () => { called.push(name); return found.includes(name); }]));
    return { present, called };
  };
  const all = { hyperframes: true, demo: true };
  assert.deepEqual(windowsPackageIds(all, probes(["python", "git", "gh", "uv", "ffmpeg", "poppler", "code", "office"]).present), []);
  assert.deepEqual(windowsPackageIds(all, probes(["git", "uv", "code"]).present), ["Python.Python.3.12", "GitHub.cli",
    "Gyan.FFmpeg", "oschwartz10612.Poppler", "TheDocumentFoundation.LibreOffice"]);
  const minimal = probes([]);
  assert.deepEqual(windowsPackageIds({ hyperframes: false, demo: false }, minimal.present),
    ["Python.Python.3.12", "Git.Git", "GitHub.cli", "astral-sh.uv"]);
  assert.deepEqual(minimal.called, ["python", "git", "gh", "uv"]);
  assert.deepEqual([...listedNames("git 2.47.0\npython@3.12 3.12.7 3.12.6\n\n")], ["git", "python@3.12"]);
  assert.deepEqual([...dpkgInstalled("git installed\ngh not-installed\nffmpeg config-files\ncurl installed\n")], ["git", "curl"]);
});

test("skill locks merge and keep the first install time", () => {
  const shared = { version: 3, skills: { a: { source: "old", installedAt: "t0", updatedAt: "t0" } }, dismissed: { x: true } };
  const merged = mergeSkillLocks(shared, [
    { version: 3, skills: { a: { source: "new", installedAt: "t1", updatedAt: "t1" } } },
    null,
    { version: 3, skills: { b: { source: "b", installedAt: "t2", updatedAt: "t2" } } },
  ]);
  assert.deepEqual(merged.skills.a, { source: "new", installedAt: "t0", updatedAt: "t1" });
  assert.equal(merged.skills.b.installedAt, "t2");
  assert.deepEqual(merged.dismissed, { x: true });
  assert.deepEqual(mergeSkillLocks(null, [{ version: 3, skills: { c: { installedAt: "t" } } }]).skills, { c: { installedAt: "t" } });
});

test("registry string values are parsed and expanded", () => {
  const output = "\r\nHKEY_CURRENT_USER\\Environment\r\n    Path    REG_EXPAND_SZ    %HOME%\\bin;C:\\tools\r\n\r\n";
  assert.equal(regString(output, { HOME: "C:\\Users\\me" }), "C:\\Users\\me\\bin;C:\\tools");
  assert.equal(regString("\nHKEY_LOCAL_MACHINE\\x\n    (Default)    REG_SZ    C:\\Word\\WINWORD.EXE\n"), "C:\\Word\\WINWORD.EXE");
  assert.equal(regString("\nHKEY_LOCAL_MACHINE\\x\n    (Default)    REG_SZ    \n"), null);
  assert.equal(regString(""), null);
});

test("pinned skill sources already in the lock are skipped", () => {
  const source = "https://github.com/acme/kit/tree/abc123/skills";
  const single = "https://github.com/acme/kit/tree/abc123/skills/one";
  const entry = (skillPath, ref = "abc123") => ({ source: "acme/kit", sourceType: "github", sourceUrl: "https://github.com/acme/kit.git", ref, skillPath });
  const lock = { version: 3, skills: { one: entry("skills/one/SKILL.md"), two: entry("skills/two/SKILL.md") } };
  const all = () => true;
  assert.equal(skillSourceInstalled(lock, source, all), true);
  assert.equal(skillSourceInstalled(lock, single, all), true);
  assert.equal(skillSourceInstalled(lock, source, (name) => name !== "two"), false);
  assert.equal(skillSourceInstalled({ skills: { one: entry("skills/one/SKILL.md", "old") } }, source, all), false);
  assert.equal(skillSourceInstalled({ skills: { one: entry("other/one/SKILL.md") } }, source, all), false);
  assert.equal(skillSourceInstalled({ skills: { one: { ...entry("skills/one/SKILL.md"), sourceType: "local" } } }, source, all), false);
  assert.equal(skillSourceInstalled(null, source, all), false);
  assert.deepEqual(pendingSkillSources([source, "https://github.com/acme/other/tree/abc123/skills"], lock, all),
    ["https://github.com/acme/other/tree/abc123/skills"]);
});

test("external skills install concurrently with ordered output and a merged lock", async (t) => {
  const state = temporary(t);
  const saved = process.env.XDG_STATE_HOME;
  t.after(() => { if (saved === undefined) delete process.env.XDG_STATE_HOME; else process.env.XDG_STATE_HOME = saved; });
  process.env.XDG_STATE_HOME = state;
  const printed = [];
  t.mock.method(console, "log", (line) => printed.push(line));
  let running = 0;
  let peak = 0;
  const runner = async (args, options) => {
    running += 1;
    peak = Math.max(peak, running);
    const source = args[1];
    assert.notEqual(options.env.XDG_STATE_HOME, state);
    await new Promise((resolve) => setTimeout(resolve, source === "first" ? 30 : 5));
    const lock = join(options.env.XDG_STATE_HOME, "skills", ".skill-lock.json");
    mkdirSync(join(options.env.XDG_STATE_HOME, "skills"), { recursive: true });
    writeFileSync(lock, JSON.stringify({ version: 3, skills: { [source]: { source, installedAt: "now" } } }));
    running -= 1;
    return { status: source === "bad" ? 1 : 0, output: `installed ${source}\n` };
  };
  await skillsAddConcurrent(["first", "second"], runner);
  assert.equal(peak, 2);
  assert.deepEqual(printed.slice(1), ["+ skills add first\ninstalled first", "+ skills add second\ninstalled second"]);
  const lock = JSON.parse(readFileSync(join(state, "skills", ".skill-lock.json"), "utf8"));
  assert.deepEqual(Object.keys(lock.skills).sort(), ["first", "second"]);
  await assert.rejects(skillsAddConcurrent(["second", "bad"], runner), /External skill installation failed: bad \(1\)/);
});

test("demo tools select pinned upstream motion skills and honor external-skill opt-outs", () => {
  const sources = externalSkillSources({ skills: true, demo: true });
  assert.ok(sources.includes(pins.motionArtDirectionSkill));
  assert.match(pins.motionArtDirectionSkill, /^https:\/\/github\.com\/iart-ai\/motion-design-skills\/tree\/[a-f0-9]{40}\/skills\/motion-art-direction$/);
  assert.equal(externalSkillSources({ skills: false, demo: true }).includes(pins.motionArtDirectionSkill), false);
  assert.equal(externalSkillSources({ skills: true, demo: false }).includes(pins.motionArtDirectionSkill), false);
  const experience = externalSkillSources({ skills: true, demo: true, playwright: true, hyperframes: true, experience: true });
  assert.equal(experience.filter((source) => source === pins.playwrightSkills).length, 1);
});

test("root-level pinned skills participate in installer reuse", () => {
  const ref = "7b7d4dbdc0a725b362317683711d77195336b34a";
  const source = `https://github.com/example/root-skill/tree/${ref}`;
  const entry = {
    source: "example/root-skill", sourceType: "github",
    sourceUrl: "https://github.com/example/root-skill.git", ref, skillPath: "SKILL.md",
  };
  const lock = { skills: { "root-skill": entry } };
  assert.equal(skillSourceInstalled(lock, source, () => true), true);
  assert.equal(skillSourceInstalled(lock, `${source}/`, () => true), true);
  assert.equal(skillSourceInstalled(lock, source, () => false), false);
  assert.equal(skillSourceInstalled({ skills: { "root-skill": { ...entry, ref: "old" } } }, source, () => true), false);
  assert.equal(skillSourceInstalled({ skills: { "root-skill": { ...entry, skillPath: undefined } } }, source, () => true), false);
});

test("memory installs, starts, waits, then registers clients", async (t) => {
  const log = [];
  let expectedReadside = true;
  const saved = { ...deps };
  t.after(() => Object.assign(deps, saved));
  Object.assign(deps, {
    which: (name) => `/bin/${name}`,
    run: (command, args) => log.push(`run ${args.at(-1)}`),
    removeBasicMemoryService: () => log.push("remove basic memory"),
    stopHindsight: () => log.push("stop"),
    waitUntilStopped: async (ports) => { assert.deepEqual(ports, [8123, 8000, 8001]); log.push("stopped"); },
    uvToolInstall: (spec) => { assert.equal(spec, pins.hindsight); log.push("install"); },
    uvToolPath: () => {},
    installMemoryRuntime: (options, command) => { assert.equal(command, "/bin/hindsight-api"); log.push("runtime"); return "/runtime/memory-launcher.mjs"; },
    waitUntilReady: async () => log.push("ready"),
    removeUpstreamSkills: () => log.push("skills"),
    register: async () => log.push("register"),
    registerMemoryHooks: (_launcher, _port, options) => {
      assert.equal(options.readside, expectedReadside);
      log.push("hooks");
    },
    refreshMemoryReadSide: () => log.push("readside"),
    retargetMemoryAliases: () => log.push("aliases"),
  });
  const order = ["remove basic memory", "stop", "stopped", "install", "runtime", "run start", "ready", "run stop"];
  await installMemory({ skills: true, memoryPort: 8123 }, {});
  assert.deepEqual(log, [...order, "skills", "register", "hooks", "readside", "aliases"]);

  log.length = 0;
  expectedReadside = false;
  await installMemory({ skills: false, readside: false, memoryPort: 8123 }, {});
  assert.deepEqual(log, [...order, "register", "hooks", "aliases"]);

  log.length = 0;
  deps.waitUntilReady = async () => { throw new Error("not ready"); };
  await assert.rejects(installMemory({ skills: true, memoryPort: 8123 }, {}), /not ready/);
  assert.deepEqual(log, ["remove basic memory", "stop", "stopped", "install", "runtime", "run start", "run stop"]);
});

test("memory routing points earlier Basic Memory registrations at Hindsight and keeps unrelated settings", (t) => {
  const directory = temporary(t);
  const config = {
    mcpServers: {
      "basic-memory": { type: "http", url: "http://127.0.0.1:8001/mcp" },
      "Basicmachines Co Basic Memory": { type: "http", url: "http://localhost:8000/mcp/", headers: { "x-test": "preserve" } },
      unrelated: { type: "http", url: "http://127.0.0.1:8765/mcp" },
    },
    otherSetting: true,
  };
  const path = join(directory, "mcp-config.json");
  writeFileSync(path, JSON.stringify(config));
  retargetMemoryAliases({ memoryPort: 8888 }, directory);
  const updated = JSON.parse(readFileSync(path, "utf8"));
  assert.deepEqual(Object.keys(updated.mcpServers), Object.keys(config.mcpServers));
  assert.equal(updated.mcpServers["basic-memory"].url, "http://127.0.0.1:8888/mcp");
  assert.equal(updated.mcpServers["Basicmachines Co Basic Memory"].url, "http://127.0.0.1:8888/mcp");
  assert.deepEqual(updated.mcpServers["Basicmachines Co Basic Memory"].headers, { "x-test": "preserve" });
  assert.deepEqual(updated.mcpServers.unrelated, config.mcpServers.unrelated);
  assert.equal(updated.otherSetting, true);
});

test("cmd quoting rejects unsafe characters and quotes spaces", () => {
  assert.equal(quoteForCmd("plain-arg"), "plain-arg");
  assert.equal(quoteForCmd("has space"), '"has space"');
  assert.throws(() => quoteForCmd('a"b'));
  assert.throws(() => quoteForCmd("%PATH%"));
});

test("which honors PATHEXT on Windows", { skip: process.platform !== "win32" }, (t) => {
  const directory = temporary(t);
  writeFileSync(join(directory, "fake-tool.CMD"), "@echo off\n");
  const saved = { PATH: process.env.PATH, PATHEXT: process.env.PATHEXT };
  t.after(() => Object.assign(process.env, saved));
  process.env.PATH = directory;
  process.env.PATHEXT = ".COM;.EXE;.CMD";
  assert.equal(which("fake-tool")?.toLowerCase(), join(directory, "fake-tool.CMD").toLowerCase());
});

test("CLI lists agents and prints a dry-run plan", () => {
  const list = cohortex("--list");
  assert.equal(list.status, 0, list.stderr);
  assert.deepEqual(list.stdout.trim().split(/\r?\n/).sort(), [...discoverAgents().keys()].sort());
  const plan = cohortex("--agents", reviewAgents.join(","), "--dry-run");
  assert.equal(plan.status, 0, plan.stderr);
  assert.match(plan.stdout, /Agents: the-nitcracker, sparring-partner\r?\n/);
  assert.match(plan.stdout, /Dry run\. Nothing was downloaded or written\./);
  assert.match(plan.stdout, /Hindsight memory: local server port=8888, starts on demand, stops when idle\./);
  const invalid = cohortex("--bogus");
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /^Installation incomplete: Unsupported argument: --bogus/);
});

test("pinned publishers resolve to runnable entry points", async () => {
  for (const name of ["rulesync", "skills", "add-mcp"]) assert.ok(existsSync(packageBin(name)), name);
  const { agents, detectGlobalAgents } = await import("add-mcp");
  assert.equal(typeof detectGlobalAgents, "function");
  assert.ok(Object.values(agents).every((agent) => Array.isArray(agent.supportedTransports)));
  for (const agent of laneHarnesses) assert.ok(agents[agent]?.supportedTransports.includes("stdio"), agent);
});

test("lane tools register only in the harnesses Foreman starts lanes in", async (t) => {
  const calls = [];
  t.mock.method(console, "warn", () => {});
  await registerLaneTools((args) => calls.push(args), "lane-tools.mjs",
    async () => ["vscode", "cline", "claude-desktop", "hermes", "github-copilot-cli", "claude-code"]);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].filter((_, index) => calls[0][index - 1] === "-a"), ["github-copilot-cli", "claude-code"]);
  await registerLaneTools((args) => calls.push(args), "lane-tools.mjs", async () => ["vscode", "hermes"]);
  assert.equal(calls.length, 1);
});

test("reinstalling the dashboard removes files the package no longer ships and keeps the settings", (t) => {
  const home = temporary(t);
  const target = join(home, ".cohortex", "foreman-dashboard");
  mkdirSync(join(target, "public", "vendor"), { recursive: true });
  writeFileSync(join(target, "public", "old-app.js"), "stale");
  writeFileSync(join(target, "public", "vendor", "extra.css"), "stale");
  writeFileSync(join(target, "leftover.mjs.bak"), "stale");
  mkdirSync(join(home, ".cohortex", "foreman"), { recursive: true });
  writeFileSync(join(home, ".cohortex", "foreman", "settings.json"), "{\"pollMinutes\": 9}\n");
  installDashboard(home);
  const list = (root, at = "") => readdirSync(join(root, at), { withFileTypes: true })
    .flatMap((entry) => (entry.isDirectory() ? list(root, join(at, entry.name)) : [join(at, entry.name)])).sort();
  const shipped = join(packageRoot, "dashboard");
  for (const folder of ["public", "providers"]) assert.deepEqual(list(join(target, folder)), list(join(shipped, folder)), folder);
  assert.equal(existsSync(join(target, "leftover.mjs.bak")), false);
  assert.ok(existsSync(join(target, "server.mjs")) && existsSync(join(target, "version.json")));
  assert.equal(readFileSync(join(home, ".cohortex", "foreman", "settings.json"), "utf8"), "{\"pollMinutes\": 9}\n");
});

test("publish writes staged agents, skills and the PR rule into an isolated home", (t) => {
  const home = temporary(t);
  environment(t, { HOME: home, USERPROFILE: home, HOME_DIR: home, XDG_CONFIG_HOME: join(home, ".config"),
    APPDATA: join(home, "AppData", "Roaming"), LOCALAPPDATA: join(home, "AppData", "Local"), COPILOT_HOME: "",
    HERMES_HOME: "", KIMI_CODE_HOME: "", DEEPAGENTS_HOME: "" });
  const pool = join(home, ".config", "poolside", "settings.yaml");
  mkdirSync(dirname(pool), { recursive: true });
  writeFileSync(pool, "subagents:\n  default: personal\n  agents:\n    personal:\n      description: Keep my agent\n      prompt: Preserve my instructions.\n");
  const references = ["memories/personal.md", "notes/first.md", "memories/personal.md"];
  const configs = ["opencode", "mimocode"].map((tool) => join(home, ".config", tool, `${tool}.jsonc`));
  for (const path of configs) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `{\n  // Personal instructions\n  "instructions": ${JSON.stringify(references)},\n}\n`);
  }
  publish({ agents: [...reviewAgents, "experiment-director"], memory: false, readside: true, dashboard: false }, home);
  const poolSettings = load(readFileSync(pool, "utf8"));
  assert.equal(poolSettings.subagents.default, "personal");
  assert.deepEqual(poolSettings.subagents.agents.personal, {
    description: "Keep my agent", prompt: "Preserve my instructions.",
  });
  for (const path of configs) {
    const text = readFileSync(path, "utf8");
    assert.deepEqual(parseJsonc(text).instructions.slice(0, references.length), references);
  }
  assert.deepEqual(readdirSync(join(home, "rulesync", "rules")).sort(),
    [
      "cohortex-code-review-routing.md",
      "cohortex-memory.md",
      "cohortex-pr-description-writing.md",
      "cohortex-specialist-routing.md",
    ]);
  assert.ok(existsSync(join(home, ".claude", "agents", "sparring-partner.md")));
  assert.ok(existsSync(join(home, ".claude", "agents", "the-nitcracker.md")));
  assert.ok(!existsSync(join(home, ".claude", "agents", "pr-walkthrough.md")));
  assert.ok(!existsSync(join(home, ".claude", "skills", "review-ensemble")));
  const alignment = join(home, ".claude", "skills", "intent-alignment", "SKILL.md");
  const instructionBody = (path) => readFileSync(path, "utf8").replace(/\r\n/g, "\n")
    .replace(/^---\n[\s\S]*?\n---\n/, "").trimStart();
  assert.match(readFileSync(alignment, "utf8"), /^name: intent-alignment\r?$/m);
  assert.equal(instructionBody(alignment), instructionBody(join(packageRoot, "skills", "intent-alignment", "SKILL.md")));
  assert.equal(instructionBody(join(home, ".claude", "agents", "the-nitcracker.md")),
    instructionBody(join(packageRoot, "agents", "code-review", "the-nitcracker.agent.md")));
  assert.equal(instructionBody(join(home, ".claude", "agents", "sparring-partner.md")),
    instructionBody(join(packageRoot, "agents", "reasoning", "sparring-partner.agent.md")));
  assert.ok(existsSync(join(home, ".claude", "agents", "experiment-director.md")));
  assert.ok(existsSync(join(home, ".claude", "skills", "ab-testing", "SKILL.md")));
  assert.equal(instructionBody(join(home, ".claude", "skills", "reasoning-first-writing", "SKILL.md")),
    instructionBody(join(packageRoot, "skills", "reasoning-first-writing", "SKILL.md")));
  assert.ok(existsSync(join(home, ".claude", "skills", "comparative-evaluation", "references", "protocol-template.md")));
  assert.ok(!existsSync(join(home, ".claude", "skills", "cohortex-memory-capture")));
  const claudeRule = join(home, ".claude", "rules", "cohortex-pr-description-writing.md");
  assert.ok(readFileSync(claudeRule, "utf8").startsWith(prRuleStart), "Claude Code rule must not be path-scoped");
  assert.equal(instructionBody(claudeRule), instructionBody(join(packageRoot, "rules", "pr-description-writing.md")));
  const copilotRule = join(home, ".copilot", "instructions", "cohortex-pr-description-writing.instructions.md");
  assert.match(readFileSync(copilotRule, "utf8").replace(/\r\n/g, "\n"), /^---\napplyTo: '\*\*\/\*'\n---\n/);
  const memoryRule = join(home, ".claude", "rules", "cohortex-memory.md");
  assert.equal(instructionBody(memoryRule),
    instructionBody(join(packageRoot, "agents", "context", "memory-manager-read-side.md")));
  writeFileSync(configs[0], '{ "instructions": invalid }');
  assert.throws(() => publish({ agents: reviewAgents, memory: false, dashboard: false }, home),
    /Invalid assistant configuration/);
});
