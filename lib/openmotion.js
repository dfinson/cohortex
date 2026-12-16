import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { loadClassification, loadShowcase, MAX_MEDIA, MEDIA_FILE, pointerPath, showcasePath, verifyShowcaseFile, writeIndexes } from "../wizard/library.mjs";
import { pins } from "./pins.js";
import { capture, InstallError, run } from "./run.js";

// Upstream paths the reader uses. Everything else, including the studio and its editing backend, stays out.
export const openmotionPaths = ["/library/", "/LICENSE", "/package.json", "/shared/", `/${showcasePath}`, "/docs/template-catalog.md", "/docs/skills.md",
  "/studio/src/motion/skillCatalog.ts", "/repository-media.json", "/studio/preview-media/", "/studio/src/motion/scene-art/"];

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

const MEDIA_TYPE = /^(video\/|image\/|application\/octet-stream)/;

async function downloadMedia(target, plan) {
  const dir = join(target, ".cohortex", "media");
  const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
  const pending = plan.files.filter((entry) => {
    if (!MEDIA_FILE.test(entry.file)) throw new Error(`unexpected media file name ${entry.file}`);
    const path = join(dir, entry.file);
    return !(existsSync(path) && sha(readFileSync(path)) === entry.sha256);
  });
  let next = 0;
  const worker = async () => {
    while (next < pending.length) {
      const entry = pending[next++];
      const response = await fetch(entry.url, { redirect: "follow" });
      if (!response.ok) throw new Error(`${entry.url} answered ${response.status}`);
      const type = response.headers.get("content-type") ?? "";
      if (!MEDIA_TYPE.test(type)) throw new Error(`${entry.url} sent ${type || "no content type"}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length !== entry.bytes || bytes.length > MAX_MEDIA) throw new Error(`${entry.url} sent ${bytes.length} bytes, expected ${entry.bytes}`);
      if (sha(bytes) !== entry.sha256) throw new Error(`${entry.url} failed its sha256 check`);
      const path = join(dir, entry.file);
      writeFileSync(`${path}.tmp`, bytes);
      renameSync(`${path}.tmp`, path);
    }
  };
  await Promise.all(Array.from({ length: Math.min(12, pending.length) }, worker));
  return pending.length;
}

// Installs the pinned library into ~/.cohortex/libraries/openmotion-<sha>, indexes it, downloads its verified preview
// media and points the reader at it, then removes other copies. Any failure fails the install and leaves the previous
// pointer in place. Large media stored in Git LFS is served only from the hosted copy its pointer hash names.
export async function installOpenMotion({ home = homedir(), pin = pins.openmotion, classification = loadClassification() } = {}) {
  const base = join(home, ".cohortex", "libraries");
  const target = join(base, `openmotion-${pin.commit}`);
  try {
    mkdirSync(base, { recursive: true });
    if (!existsSync(target)) fetchOpenMotion(base, target, pin);
    else if (!existsSync(join(target, "repository-media.json"))) {
      // An install from before the preview media paths were added: fetch the full path set and swap it in.
      const fresh = `${target}.refresh`;
      rmSync(fresh, { recursive: true, force: true });
      fetchOpenMotion(base, fresh, pin);
      rmSync(target, { recursive: true, force: true });
      renameSync(fresh, target);
    }
    // Existing sparse installs already have the catalog, validator and GSAP. Backfill just
    // the missing generator, without replacing the checkout or downloading the media again.
    if (pin.commit === pins.openmotion.commit) {
      const file = join(target, showcasePath);
      if (!existsSync(file)) {
        const url = `https://raw.githubusercontent.com/nexu-io/openmotion/${pin.commit}/${showcasePath}`;
        const response = await fetch(url);
        if (!response.ok) throw new Error(`${url} answered ${response.status}`);
        const bytes = Buffer.from(await response.arrayBuffer());
        verifyShowcaseFile(showcasePath, bytes);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(`${file}.tmp`, bytes);
        renameSync(`${file}.tmp`, file);
      }
      await loadShowcase(target);
    }
    const manifest = writeIndexes(target, pin.commit, classification);
    const downloaded = await downloadMedia(target, JSON.parse(readFileSync(join(target, ".cohortex", "media-plan.json"), "utf8")));
    const pointer = pointerPath(home);
    writeFileSync(`${pointer}.tmp`, `${JSON.stringify({ path: target, commit: pin.commit, repository: pin.repository }, null, 2)}\n`);
    renameSync(`${pointer}.tmp`, pointer);
    for (const entry of readdirSync(base)) {
      if (/^\.?openmotion-/.test(entry) && join(base, entry) !== target) rmSync(join(base, entry), { recursive: true, force: true });
    }
    console.log(`OpenMotion library ${pin.commit.slice(0, 12)} installed: ${manifest.counts.items} items, ${manifest.excluded.length} excluded by license, ${downloaded} preview files downloaded`);
  } catch (error) {
    throw new InstallError(`OpenMotion library install failed: ${error.message}`);
  }
}