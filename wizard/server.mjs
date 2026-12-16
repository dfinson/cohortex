// Launches the creative direction wizard as a spec site. The launch file becomes a small Hugo site built with the
// spec-site layouts, one page per stage, served by the spec-site server with creative.mjs as its extension. Reviewers
// comment on any page through the same review store, the owner makes the picks, and completing the Summary
// page writes the brief.
//   node server.mjs --launch <film>.launch.json [--home dir]
//   node server.mjs --score <film>.brief.json --cues <cues.json> [--approve <quote>]
// Prints one JSON line per event: ready (owner url, review url, state, brief, store), then complete when the brief is
// written, closed on a signal, or error.
import { spawn, execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { connect, createServer } from "node:net";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { openSession, scoreFilm } from "./creative.mjs";

export {
  compileBrief, identityOption, initialState, measureTrack, validateLaunch, validateState, outlinesOf, chosenOutline,
  lengthOf, paceFor, voiceName, LAUNCH_CONTRACT, BRIEF_CONTRACT, SOURCES, SHAPES, openSession, creativeHandler,
} from "./creative.mjs";

const here = dirname(fileURLToPath(import.meta.url));

const PAGES = [
  { stage: "outline", title: "Outline", says: "The order the film explains its subject in: the whole first, then each section and how it follows from the one before, and how long each section runs." },
  { stage: "evidence", title: "Evidence", says: "What the viewer sees as proof in each section: real captures, code, diagrams or measured results." },
  { stage: "visual", title: "Visual direction", says: "How the film looks: its type, colour and layout." },
  { stage: "motion", title: "Motion", says: "How things move and how one section hands over to the next." },
  { stage: "audio", title: "Audio", says: "The voice, the music and how they are mixed." },
  { stage: "delivery", title: "Delivery", says: "Length, format and where the film goes." },
  { stage: "summary", title: "Summary", says: "Every decision in one place. Complete and send to Technical Demo writes the brief the film is made from." },
];

// The installed spec site sits beside the wizard; in this repository it is templates/spec-site.
export function specSiteDir(home = homedir()) {
  const candidates = [resolve(here, "..", "templates", "spec-site"), resolve(here, "..", "spec-site"), join(home, ".cohortex", "spec-site")];
  const found = candidates.find((dir) => existsSync(join(dir, "serve.mjs")) && existsSync(join(dir, "node_modules", "hugo-extended")));
  if (!found) {
    const error = new Error("The spec site is not installed with its dependencies. Rerun the Cohortex installer.");
    error.code = "SPEC_SITE_MISSING";
    throw error;
  }
  return found;
}

const front = (fields) => `---\n${Object.entries(fields).map(([key, value]) => `${key}: ${JSON.stringify(value)}`).join("\n")}\n---\n\n`;
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const yamlPath = (path) => JSON.stringify(path.replaceAll("\\", "/"));

// Writes the Hugo content, data and configuration for one launch. Picks and comments live elsewhere, so a relaunch
// regenerates the site from the launch file without losing either.
export function writeSite({ session, siteDir, port, sharePort }) {
  const { launch } = session;
  const context = launch.context;
  const name = context.title || launch.film.replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());
  const title = `Creative direction: ${name}`;
  for (const part of ["content", "data", "public"]) rmSync(join(siteDir, part), { recursive: true, force: true });
  mkdirSync(join(siteDir, "content"), { recursive: true });
  mkdirSync(join(siteDir, "data"), { recursive: true });

  // Each stage is its own full-page app view, so comments stay with the stage they were made on.
  const first = PAGES.find(({ stage }) => !session.state.stages[stage]?.settled);
  writeFileSync(join(siteDir, "content", "_index.md"), front({ title, type: "app", redirect: `/${first.stage}/` }));
  PAGES.forEach((page, index) => {
    writeFileSync(join(siteDir, "content", `${page.stage}.md`), front({ title: page.title, type: "app", page: page.stage, weight: 10 + index }));
  });
  const titles = Object.fromEntries([["index", title], ...PAGES.map((page) => [page.stage, page.title])]);
  writeFileSync(join(siteDir, "content", "annotations.md"), `---\ntitle: "All comments"\ntype: docs\nweight: 2\nsidebar:\n  hide: true\n  exclude: true\ntoc: false\n---\n\n` +
    `<div class="annot-overview" data-titles='${escapeHtml(JSON.stringify(titles))}'><p>Loading notes...</p></div>\n`);
  writeFileSync(join(siteDir, "data", "review-questions.json"), JSON.stringify({ specSlug: launch.film, questions: {} }, null, 2));
  writeFileSync(join(siteDir, "data", "option_order.json"), "{}\n");
  writeFileSync(join(siteDir, "hugo.yaml"), [
    `baseURL: http://127.0.0.1:${port}/`,
    `title: ${JSON.stringify(title)}`,
    `resourceDir: ${yamlPath(join(siteDir, "resources"))}`,
    "module:",
    "  mounts:",
    `    - {source: ${yamlPath(join(siteDir, "content"))}, target: content}`,
    `    - {source: ${yamlPath(join(siteDir, "data"))}, target: data}`,
    "    - {source: layouts, target: layouts}",
    "    - {source: assets, target: assets}",
    "    - {source: static, target: static}",
    "params:",
    `  sharePort: ${sharePort}`,
    "  extension:",
    "    styles: ['/_creative/app/creative.css']",
    "    scripts: ['/_creative/app/creative.js']",
    "",
  ].join("\n"));
}

function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });
}

function buildSite(specSite, siteDir) {
  const hugo = join(specSite, "node_modules", "hugo-extended", "dist", "cli.mjs");
  return new Promise((resolveBuild, reject) => {
    execFile(process.execPath, [hugo, "--minify", "--gc", "--config", `hugo.yaml,${join(siteDir, "hugo.yaml")}`, "--destination", join(siteDir, "public")],
      { cwd: specSite, maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
        if (!error) return resolveBuild(stdout);
        const failure = new Error(`The site did not build: ${(stderr || stdout || error.message).trim()}`);
        failure.code = "SITE_BUILD_FAILED";
        reject(failure);
      });
  });
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const readJson = (file) => { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; } };
const listening = (port) => new Promise((answer) => {
  const socket = connect({ port, host: "127.0.0.1" });
  socket.once("connect", () => { socket.destroy(); answer(true); });
  socket.once("error", () => answer(false));
});

// Starts the wizard for a launch file and resolves with its handle once the owner page answers.
export async function launchWizard({ launch, home = homedir(), onComplete = () => {} }) {
  const session = await openSession({ launch, home });
  const specSite = specSiteDir(home);
  const base = resolve(launch).replace(/(\.launch)?\.json$/i, "");
  const siteDir = `${base}.site`;
  const store = `${base}.review`;
  mkdirSync(store, { recursive: true });
  const port = await freePort();
  let sharePort = await freePort();
  while (sharePort === port) sharePort = await freePort();
  writeSite({ session, siteDir, port, sharePort });
  await buildSite(specSite, siteDir);

  // A completion from an earlier run of this launch does not end this one.
  const opened = new Date().toISOString();
  writeFileSync(join(store, "review.json"), JSON.stringify({ opened }, null, 2));
  rmSync(join(store, "owner-url"), { force: true });
  const child = spawn(process.execPath, [join(specSite, "serve.mjs")], {
    cwd: specSite, windowsHide: true, stdio: ["ignore", "ignore", "pipe"],
    env: { ...process.env, SPEC_STORE: store, SPEC_PORT: String(port), SPEC_SHARE_PORT: String(sharePort), SPEC_AGENT_NAME: "Technical Demo",
      SPEC_DIST: join(siteDir, "public"), SPEC_DATA: join(siteDir, "data"), SPEC_EXTENSION: join(here, "creative.mjs"),
      SPEC_EXTENSION_CONFIG: JSON.stringify({ launch: resolve(launch), home }) },
  });
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk; });
  let exited = null;
  child.on("exit", (code) => { exited = code ?? 1; });

  const ownerFile = join(store, "owner-url");
  for (let waited = 0; !(existsSync(ownerFile) && await listening(port) && await listening(sharePort)); waited += 100) {
    if (exited !== null || waited > 30000) {
      child.kill();
      const error = new Error(`The review server did not start: ${stderr.trim() || "no owner link after 30 seconds"}`);
      error.code = "SERVER_FAILED";
      throw error;
    }
    await sleep(100);
  }
  const url = readFileSync(ownerFile, "utf8").trim();

  let stopped = false;
  const stop = () => { stopped = true; if (exited === null) child.kill(); };
  (async () => {
    const closedFile = join(store, "closed.json");
    while (!stopped) {
      const closed = readJson(closedFile);
      if (closed && Date.parse(closed.time) >= Date.parse(opened)) {
        stop();
        const brief = readJson(session.briefPath);
        onComplete({ brief: session.briefPath, summary: brief?.summary ?? null, revision: brief?.revision ?? closed.revision ?? null });
        return;
      }
      await sleep(500);
    }
  })();
  return { url, review: `http://127.0.0.1:${port}/`, state: session.statePath, brief: session.briefPath, store, site: siteDir, stop };
}

function args(argv) {
  const out = {};
  const usage = "Usage: server.mjs --launch <file> [--home dir] | --score <brief> --cues <file> [--approve <quote>]";
  for (let i = 0; i < argv.length; i++) {
    const flag = /^--(launch|home|score|cues|approve)$/.exec(argv[i]);
    if (!flag || i + 1 >= argv.length || flag[1] in out) throw new Error(usage);
    out[flag[1]] = argv[++i];
  }
  if (out.launch ? ("score" in out || "cues" in out || "approve" in out) : (!out.score || !out.cues || "home" in out)) throw new Error(usage);
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const print = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);
  try {
    const options = args(process.argv.slice(2));
    if (options.score) {
      const result = await scoreFilm(options.score, options.cues, options.approve);
      print({ event: result.track ? "score" : "estimate", ...result });
      process.exit(0);
    }
    const handle = await launchWizard({
      ...options,
      onComplete: (result) => { print({ event: "complete", ...result }); process.exit(0); },
    });
    print({ event: "ready", url: handle.url, review: handle.review, state: handle.state, brief: handle.brief, store: handle.store });
    for (const signal of ["SIGINT", "SIGTERM"]) {
      process.on(signal, () => { handle.stop(); print({ event: "closed", signal, state: handle.state }); process.exit(130); });
    }
  } catch (error) {
    print({ event: "error", code: error.code ?? (process.argv.includes("--score") ? "SCORE_FAILED" : "LAUNCH_INVALID"), error: error.message });
    process.exit(2);
  }
}
