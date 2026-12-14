import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { classificationDigest, loadClassification, pointerPath, writeIndexes } from "../wizard/library.mjs";
import { pins } from "./pins.js";
import { capture, run } from "./run.js";

// Upstream paths the reader uses. Everything else, including the studio and its editing backend, stays out.
export const openmotionPaths = ["/library/", "/LICENSE", "/package.json", "/shared/", "/docs/template-catalog.md", "/docs/skills.md",
  "/studio/src/motion/skillCatalog.ts"];

const readJson = (path) => { try { return JSON.parse(readFileSync(path, "utf8")); } catch { return null; } };

// "current" when the installed copy is at the pin and its indexes were built from this classification, "reindex" when
// only the classification differs, otherwise "fetch".
export function openmotionState(home = homedir(), pin = pins.openmotion, classification = loadClassification()) {
  const pointer = readJson(pointerPath(home));
  const manifest = pointer?.commit === pin.commit ? readJson(join(pointer.path, ".cohortex", "manifest.json")) : null;
  if (manifest?.commit !== pin.commit) return "fetch";
  return manifest.classification?.digest === classificationDigest(classification) ? "current" : "reindex";
}

export const openmotionCurrent = (home = homedir(), pin = pins.openmotion) => openmotionState(home, pin) === "current";

// Rebuilds the indexes of the installed copy beside the old ones and swaps them in only once complete, so a failure
// leaves the previous indexes in use.
function reindexOpenMotion(root, pin, classification) {
  const live = join(root, ".cohortex");
  const staging = mkdtempSync(join(root, ".cohortex-"));
  const previous = `${staging}-previous`;
  try {
    const manifest = writeIndexes(root, pin.commit, classification, staging);
    renameSync(live, previous);
    try { renameSync(staging, live); } catch (error) { renameSync(previous, live); throw error; }
    rmSync(previous, { recursive: true, force: true });
    return manifest;
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

// Fetches the pinned library into ~/.cohortex/libraries/openmotion-<sha>, builds its indexes and only then points the
// reader at it. A failed or partial fetch leaves the previous pointer and copy untouched; with no previous copy the
// reader reports the library unavailable. Large media stored in Git LFS stays a pointer and is never served.
export function installOpenMotion({ home = homedir(), pin = pins.openmotion, classification = loadClassification() } = {}) {
  const state = openmotionState(home, pin, classification);
  if (state === "current") {
    console.log(`OpenMotion library current at ${pin.commit.slice(0, 12)}`);
    return true;
  }
  if (state === "reindex") {
    const root = readJson(pointerPath(home)).path;
    try {
      const manifest = reindexOpenMotion(root, pin, classification);
      console.log(`OpenMotion library ${pin.commit.slice(0, 12)} reindexed for classification ${classification.version}: ${manifest.counts.items} items, ${manifest.excluded.length} excluded by license`);
      return true;
    } catch (error) {
      console.warn(`OpenMotion library not reindexed (${error.message}). The previous copy stays in use.`);
      return false;
    }
  }
  const base = join(home, ".cohortex", "libraries");
  const target = join(base, `openmotion-${pin.commit}`);
  mkdirSync(base, { recursive: true });
  const staging = mkdtempSync(join(base, ".openmotion-"));
  const env = { ...process.env, GIT_LFS_SKIP_SMUDGE: "1", GIT_TERMINAL_PROMPT: "0" };
  const git = (args, options = {}) => run("git", ["-c", "core.longpaths=true", "-C", staging, ...args], { env, ...options });
  try {
    git(["init", "-q"]);
    git(["remote", "add", "origin", pin.repository]);
    git(["sparse-checkout", "set", "--no-cone", ...openmotionPaths]);
    git(["fetch", "--depth", "1", "--filter=blob:none", "origin", pin.commit]);
    git(["-c", "advice.detachedHead=false", "checkout", "-q", "FETCH_HEAD"]);
    const head = capture("git", ["-C", staging, "rev-parse", "HEAD"], { env, quiet: true });
    if (head !== pin.commit) throw new Error(`fetched ${head}, expected ${pin.commit}`);
    rmSync(join(staging, ".git"), { recursive: true, force: true });
    const manifest = writeIndexes(staging, pin.commit, classification);
    rmSync(target, { recursive: true, force: true });
    renameSync(staging, target);
    const pointer = pointerPath(home);
    writeFileSync(`${pointer}.tmp`, `${JSON.stringify({ path: target, commit: pin.commit, repository: pin.repository }, null, 2)}\n`);
    renameSync(`${pointer}.tmp`, pointer);
    for (const entry of readdirSync(base)) {
      if (/^openmotion-[0-9a-f]{40}$/.test(entry) && join(base, entry) !== target) rmSync(join(base, entry), { recursive: true, force: true });
    }
    console.log(`OpenMotion library ${pin.commit.slice(0, 12)}: ${manifest.counts.items} items, ${manifest.excluded.length} excluded by license`);
    return true;
  } catch (error) {
    rmSync(staging, { recursive: true, force: true });
    const kept = existsSync(pointerPath(home)) ? "The previous copy stays in use." : "The creative library is unavailable until the installer is rerun.";
    console.warn(`OpenMotion library not installed (${error.message}). ${kept}`);
    return false;
  }
}
