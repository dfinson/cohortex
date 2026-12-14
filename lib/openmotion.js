import { existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { loadClassification, pointerPath, writeIndexes } from "../wizard/library.mjs";
import { pins } from "./pins.js";
import { capture, InstallError, run } from "./run.js";

// Upstream paths the reader uses. Everything else, including the studio and its editing backend, stays out.
export const openmotionPaths = ["/library/", "/LICENSE", "/package.json", "/shared/", "/docs/template-catalog.md", "/docs/skills.md",
  "/studio/src/motion/skillCatalog.ts"];

function fetchOpenMotion(base, target, pin) {
  const staging = mkdtempSync(join(base, ".openmotion-"));
  const env = { ...process.env, GIT_LFS_SKIP_SMUDGE: "1", GIT_TERMINAL_PROMPT: "0" };
  const git = (args) => run("git", ["-c", "core.longpaths=true", "-C", staging, ...args], { env });
  try {
    git(["init", "-q"]);
    git(["remote", "add", "origin", pin.repository]);
    git(["sparse-checkout", "set", "--no-cone", ...openmotionPaths]);
    git(["fetch", "--depth", "1", "--filter=blob:none", "origin", pin.commit]);
    git(["-c", "advice.detachedHead=false", "checkout", "-q", "FETCH_HEAD"]);
    const head = capture("git", ["-C", staging, "rev-parse", "HEAD"], { env, quiet: true });
    if (head !== pin.commit) throw new Error(`fetched ${head}, expected ${pin.commit}`);
    rmSync(join(staging, ".git"), { recursive: true, force: true });
    renameSync(staging, target);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

// Installs the pinned library into ~/.cohortex/libraries/openmotion-<sha>, indexes it and points the reader at it,
// then removes other copies. Any failure fails the install and leaves the previous copy in place. Large media
// stored in Git LFS stays a pointer and is never served.
export function installOpenMotion({ home = homedir(), pin = pins.openmotion, classification = loadClassification() } = {}) {
  const base = join(home, ".cohortex", "libraries");
  const target = join(base, `openmotion-${pin.commit}`);
  try {
    mkdirSync(base, { recursive: true });
    if (!existsSync(target)) fetchOpenMotion(base, target, pin);
    const manifest = writeIndexes(target, pin.commit, classification);
    const pointer = pointerPath(home);
    writeFileSync(`${pointer}.tmp`, `${JSON.stringify({ path: target, commit: pin.commit, repository: pin.repository }, null, 2)}\n`);
    renameSync(`${pointer}.tmp`, pointer);
    for (const entry of readdirSync(base)) {
      if (/^\.?openmotion-/.test(entry) && join(base, entry) !== target) rmSync(join(base, entry), { recursive: true, force: true });
    }
    console.log(`OpenMotion library ${pin.commit.slice(0, 12)} installed: ${manifest.counts.items} items, ${manifest.excluded.length} excluded by license`);
  } catch (error) {
    throw new InstallError(`OpenMotion library install failed: ${error.message}`);
  }
}