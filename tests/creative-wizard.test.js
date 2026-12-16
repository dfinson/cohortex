import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { installOpenMotion } from "../lib/openmotion.js";
import { runCatalog } from "../wizard/catalog.mjs";
import { isPermissive, loadClassification, readItems, safeRead, writeIndexes } from "../wizard/library.mjs";
import { compileBrief, creativeHandler, identityOption, initialState, measureTrack, openSession, PREFIX, validateLaunch, validateState } from "../wizard/creative.mjs";

const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const rules = loadClassification().conflicts;

function put(root, rel, body) {
  const path = join(root, ...rel.split("/"));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof body === "string" ? body : JSON.stringify(body));
}

const template = (name, width, height, use) => ({
  entry: { width, height },
  locales: { en: { original: { templateName: name, summary: `${name} summary`, visualPresentation: "interface animation",
    promotionalUseCases: use, durationSeconds: "12" } } },
});

// A small library in the upstream layout: one skill with a permissive license, one proprietary, one with no known
// license, one card without a directory, components with no license of their own, a permissive AND expression and an
// OFL part, an invalid template ID and a Git LFS pointer in place of a still.
function fixtureHome(t) {
  const home = mkdtempSync(join(tmpdir(), "cohortex-wizard-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = join(home, ".cohortex", "libraries", `openmotion-${COMMIT}`);
  put(root, "library/templates/catalog/catalog.json", { publication: { version: "0.9.7" }, templateIds: ["motion-alpha", "motion-beta", "Bad ID"] });
  put(root, "library/templates/catalog/motion-alpha/template.json", template("Alpha", 1920, 1080, "product launch"));
  put(root, "library/templates/catalog/motion-alpha/TEMPLATE.md", "# Alpha\n");
  put(root, "library/templates/catalog/motion-alpha/source/motion.md", "Ease out, 400 ms.\n");
  put(root, "library/templates/catalog/motion-alpha/source/demos/sequence.html", "<p>demo</p>");
  put(root, "library/templates/catalog/motion-beta/template.json", template("Beta", 1080, 1920, "brand promotion"));
  put(root, "library/templates/catalog/motion-beta/TEMPLATE.md", "# Beta\n");
  put(root, "library/templates/catalog/motion-beta/source/demos/sequence.html", "<p>demo</p>");
  put(root, "library/templates/catalog/motion-beta/source/assets/reference-1.webp",
    `version https://git-lfs.github.com/spec/v1\noid sha256:${"a".repeat(64)}\nsize 1234\n`);
  put(root, "studio/src/motion/skillCatalog.ts", [
    "export const cards = [",
    "  { id: 'good-skill', title: 'Good skill', useWhen: 'Explain a flow', license: 'MIT', category: 'Explainers', cover: archivedSkillPoster('x') },",
    "  { id: 'closed-skill', title: 'Closed', useWhen: 'x', license: 'Proprietary', category: 'Explainers' },",
    "  { id: 'ghost-skill', title: 'Ghost', useWhen: 'x', license: 'MIT', category: 'Explainers' },",
    "];",
  ].join("\n"));
  for (const id of ["good-skill", "closed-skill", "unlisted-skill"]) put(root, `library/skills/${id}/SKILL.md`, `---\nname: ${id}\n---\nBody\n`);
  put(root, "studio/src/motion/scene-art/x.webp", "RIFF\u0000\u0000\u0000\u0000WEBPVP8 ");
  put(root, "repository-media.json", { files: [] });
  put(root, "library/brand-kits/catalog.json", { entries: [{ id: "acme", name: "Acme", category: "Tech", description: "Bold", tags: ["Bold"],
    sample: { style: { font: "Inter" }, colors: ["#101010"] } }] });
  put(root, "library/design/systems/catalog.json", { systems: [{ id: "mono", title: "Mono", category: "Minimal", description: "Plain", swatches: ["#fff"] }] });
  put(root, "library/design/systems/mono/DESIGN.md", "Use one typeface.\n");
  put(root, "library/components/registry/catalog.json", { revision: "r1", items: [
    { name: "wipe-left", title: "Wipe left", type: "block", description: "A wipe", tags: ["transition"] },
    { name: "dual-wipe", title: "Dual wipe", type: "block", description: "Two wipes", tags: ["transition"], license: "Apache-2.0 AND MIT" },
    { name: "font-swap", title: "Font swap", type: "block", description: "Bundles a font", tags: ["transition"], license: "MIT AND OFL-1.1" }] });
  writeIndexes(root, COMMIT);
  put(home, ".cohortex/libraries/openmotion.json", { path: root, commit: COMMIT, repository: "https://github.com/nexu-io/openmotion" });
  return { home, root, items: new Map(readItems(root).map((item) => [item.id, item])) };
}

const TERMINAL = "cohortex:technique/terminal-capture";
const CODE = "cohortex:technique/code-walkthrough";
const RESULT_FIRST = "cohortex:technique/result-first";
const QUESTION_FIRST = "cohortex:technique/question-first";

// Two outlines of the same film in different shapes. Each length covers every section of its outline.
const outlinesFor = (parts = [{ label: "Terminal take", seconds: 12.4, section: "ask" }, { label: "Narration", seconds: 18, section: "plan" }]) => [
  { id: "plan-walk", title: "From request to plan", shape: "process", reason: "Follows one run", recommended: true,
    sections: [
      { id: "ask", heading: "The request", says: "A maintainer asks what the installer will touch", evidence: [TERMINAL] },
      { id: "plan", heading: "The plan", says: "The dry run lists every file before changing any", link: "The request produces the plan",
        evidence: [TERMINAL, CODE] }],
    lengths: [{ covers: "Request and plan", reason: "Both sections at full depth", parts }] },
  { id: "plan-why", title: "Why a dry run comes first", shape: "argument",
    sections: [
      { id: "claim", heading: "Look before you write", says: "Listing changes first makes an install reviewable", evidence: [CODE] },
      { id: "proof", heading: "The list", says: "The plan names each file", link: "The claim rests on the list", evidence: [TERMINAL] }],
    lengths: [{ covers: "Claim and proof", parts: [{ label: "Code", seconds: 10, section: "claim" }, { label: "Terminal", seconds: 10, section: "proof" }] }] },
];

const contextFor = (extra = {}) => ({ intent: "Show the dry run", subject: "cohortex installer", audience: "maintainers",
  shape: "process", startsFrom: "A maintainer types: show me what the installer will touch",
  whole: "The dry run lists every file the installer would change before it changes any.",
  objectives: ["trust the plan"], scope: "dry run only", evidence: ["bin/cohortex.js"], constraints: [], preferences: [], ...extra });

const launchFor = (overrides = {}) => ({
  contract: "cohortex.creative-wizard.launch/1", film: "dry-run", context: contextFor(),
  stages: { outline: { outlines: outlinesFor(), options: [{ id: QUESTION_FIRST, reason: "What will it touch?", recommended: true },
    { id: RESULT_FIRST, reason: "The plan is the result" }] },
  evidence: { options: [{ id: TERMINAL, reason: "The real dry run" }, { id: CODE, reason: "Where the plan is built" }] },
  visual: { options: [{ id: "openmotion:template/alpha", reason: "Wide and calm" }, { id: "openmotion:template/beta", reason: "Tall and bold" },
    { id: "openmotion:brandkit/acme", reason: "Bold and dark" }] },
  motion: { options: [{ id: "openmotion:template/alpha", reason: "Eases out" }, { id: "openmotion:template/beta", reason: "A tall frame" }] } },
  ...overrides,
});

test("the library index keeps provenance and leaves out items without a permissive license", (t) => {
  const { home, root, items } = fixtureHome(t);
  const manifest = JSON.parse(readFileSync(join(root, ".cohortex", "manifest.json"), "utf8"));
  assert.equal(manifest.counts.templates, 2);
  assert.deepEqual(manifest.excluded.map((entry) => entry.id).sort(),
    ["openmotion:component/font-swap", "openmotion:skill/closed-skill", "openmotion:skill/ghost-skill", "openmotion:skill/unlisted-skill"]);
  assert.ok(items.has("openmotion:skill/good-skill"));
  assert.equal(items.get("openmotion:component/dual-wipe").license, "Apache-2.0 AND MIT");
  assert.equal(items.get("openmotion:component/wipe-left").license, "Apache-2.0");
  for (const item of items.values()) {
    assert.ok(isPermissive(item.license), item.id);
    assert.ok(item.use, item.id);
    if (item.source !== "cohortex") assert.equal(item.commit, COMMIT.slice(0, 12), item.id);
  }
  assert.equal(items.get("openmotion:brandkit/acme").use, "apply-palette-type");
  assert.equal(items.get("openmotion:component/wipe-left").use, "adapt-code");
  assert.equal(items.get("openmotion:template/alpha").example.type, "demo");
  assert.throws(() => safeRead(root, "library/templates/catalog/motion-beta/source/assets/reference-1.webp"), /LFS pointer/);
  assert.throws(() => safeRead(root, "library/../../outside"), /Rejected path/);
  assert.equal(runCatalog(["search", "wipe", "--stage", "motion"], home).items[0].id, "openmotion:component/wipe-left");
  assert.throws(() => runCatalog(["search", "--stage", "story"], home), /now outline/);
});

test("a failed fetch fails the install and keeps the previous copy; the pinned copy is indexed without a fetch", async (t) => {
  const { home, root } = fixtureHome(t);
  const quiet = async (fn) => { const { log } = console; console.log = () => {}; try { return await fn(); } finally { console.log = log; } };
  const unreachable = join(home, "no-such-repository");
  const pointerFile = join(home, ".cohortex", "libraries", "openmotion.json");
  const pointer = readFileSync(pointerFile, "utf8");
  await assert.rejects(quiet(() => installOpenMotion({ home, pin: { repository: unreachable, commit: "f".repeat(40) } })),
    /OpenMotion library install failed/);
  assert.equal(readFileSync(pointerFile, "utf8"), pointer);
  assert.deepEqual(readdirSync(join(home, ".cohortex", "libraries")).sort(), [`openmotion-${COMMIT}`, "openmotion.json"]);
  await quiet(() => installOpenMotion({ home, pin: { repository: unreachable, commit: COMMIT } }));
  assert.equal(JSON.parse(readFileSync(join(root, ".cohortex", "manifest.json"), "utf8")).commit, COMMIT);
});
test("only format options carry a shipped demo; Audio and Delivery options carry no stand-in preview", () => {
  const publicDir = fileURLToPath(new URL("../wizard/public/", import.meta.url));
  const options = loadClassification().cohortex.filter((item) => item.field);
  assert.ok(options.length > 0);
  for (const item of options) {
    const ex = item.example;
    if (item.field !== "format") { assert.ok(!ex, item.id); continue; }
    assert.equal(ex.type, "demo", item.id);
    assert.ok(existsSync(join(publicDir, ex.path.split("#")[0])), `${item.id} ${ex.path}`);
  }
});

test("the four catalog calls read the local copy", (t) => {
  const { home } = fixtureHome(t);
  const list = runCatalog(["openmotion_list_templates"], home);
  assert.equal(list.total, 2);
  assert.ok(existsSync(list.indexPath));
  assert.equal(runCatalog(["openmotion_list_skills"], home).total, 1);
  const alpha = runCatalog(["openmotion_get_template", "motion-alpha"], home);
  assert.equal(alpha.motionDocument.content, "Ease out, 400 ms.\n");
  assert.equal(alpha.version.commit, COMMIT);
  assert.equal(runCatalog(["openmotion_get_skill", "good-skill"], home).license, "MIT");
  assert.throws(() => runCatalog(["openmotion_get_skill", "closed-skill"], home), /excluded/);
  assert.throws(() => runCatalog(["openmotion_get_template", "good-skill"], home), /Not a template ID/);
  assert.equal(runCatalog(["reference", "openmotion:design-system/mono"], home).document, "Use one typeface.\n");


});

test("a launch states the whole first, offers outlines whose lengths cover every section and openings that fit their shape", (t) => {
  const { items } = fixtureHome(t);
  const base = launchFor();
  const three = ["result-first", "failure-first", "question-first"].map((id) => ({ id: `cohortex:technique/${id}` }));
  const offered = validateLaunch(launchFor({ stages: { ...base.stages, outline: { outlines: outlinesFor(), options: three },
    evidence: { options: [...base.stages.evidence.options, { id: "openmotion:skill/good-skill" }] } } }), items);
  assert.equal(offered.stages.outline.options.length, 3);
  assert.equal(offered.stages.evidence.options.length, 3);
  assert.throws(() => validateLaunch(launchFor({ context: contextFor({ whole: "" }) }), items), /context\.whole/);
  assert.throws(() => validateLaunch(launchFor({ context: contextFor({ startsFrom: undefined }) }), items), /context\.startsFrom/);
  assert.throws(() => validateLaunch(launchFor({ stages: { story: { options: three } } }), items), /story stage is now outline/);
  const comparison = outlinesFor().map((outline) => ({ ...outline, shape: "comparison" }));
  assert.throws(() => validateLaunch(launchFor({ context: contextFor({ shape: "comparison" }),
    stages: { ...base.stages, outline: { outlines: comparison, options: [{ id: RESULT_FIRST }] } } }), items), /does not open a comparison/);
  const [walk] = outlinesFor([{ label: "Terminal take", seconds: 12, section: "ask" }]);
  assert.throws(() => validateLaunch(launchFor({ stages: { ...base.stages, outline: { outlines: [walk] } } }), items),
    /leaves out "The plan"; every length covers every section/);
  assert.throws(() => validateLaunch(launchFor({ stages: { ...base.stages, outline: { outlines: [{ ...walk, lengths: [],
    sections: [walk.sections[0], { ...walk.sections[1], link: undefined }] }] } } }), items), /needs its link/);
  assert.throws(() => validateLaunch(launchFor({ stages: { ...base.stages, evidence: { options: [{ id: TERMINAL }] } } }), items),
    /shows "cohortex:technique\/code-walkthrough", which is not among the evidence options/);
  assert.throws(() => validateLaunch(launchFor({ stages: { ...base.stages, visual: { status: "settled", value: "navy and Inter", source: "subject" } } }), items),
    /cannot be settled by something found in the subject/);
  assert.throws(() => validateLaunch(launchFor({ stages: { ...base.stages, outline: { outlines: outlinesFor(),
    options: [{ id: "openmotion:component/wipe-left" }] } } }), items), /does not belong to outline/);
  assert.throws(() => validateLaunch(launchFor({ stages: { ...base.stages, outline: { outlines: outlinesFor(),
    options: [{ id: "openmotion:skill/closed-skill" }] } } }), items), /Unknown option/);

  const identity = { stage: "visual", field: "identity", value: "navy and Inter from the app header", source: "subject", from: "app/header.css",
    tokens: { bg: "#0b1f3a", fg: "#ffffff", accent: "#3b82f6", fontBody: "Inter" } };
  const unavailable = { stage: "audio", field: "voice", source: "unavailable", from: "memory store unreachable" };
  const remembered = { stage: "audio", field: "narration", value: "Steady explainer", source: "remembered", from: "project notes" };
  const oldStory = { stage: "story", value: "Open on the question", source: "remembered", from: "project notes" };
  const withIdentity = new Map(items).set("cohortex:option/identity-derived", identityOption(identity));
  const launch = validateLaunch(launchFor({ context: contextFor({ preferences: [identity, unavailable, remembered, oldStory] }) }), withIdentity);
  const visual = launch.stages.visual.options;
  assert.equal(visual.at(-1).id, "cohortex:option/identity-derived");
  assert.equal(visual.at(-1).recommended, false);
  assert.equal(launch.context.preferences[1].value, null);
  assert.equal(launch.context.preferences[3].stage, "outline");

  const state = initialState(launch, "hash");
  assert.deepEqual(state.stages.audio.unavailable, ["voice"]);
  assert.equal(state.stages.audio.fields.voice, undefined);
  assert.deepEqual(state.stages.audio.fields.narration, { source: "remembered", value: "Steady explainer" });
  assert.deepEqual(state.stages.visual.choices, []);
});

test("conflicting choices, foreign items and unknown sources are refused; changing the outline drops what belonged to the old one", (t) => {
  const { items } = fixtureHome(t);
  const launch = validateLaunch(launchFor(), items);
  const base = { launch: "hash", stages: {} };
  assert.throws(() => validateState({ ...base, stages: { audio: { fields: {
    music: { source: "user", id: "cohortex:option/music-none" }, rhythm: { source: "user", id: "cohortex:option/rhythm-follow-music" } } } } },
  launch, items, rules), /cannot be combined/);
  assert.throws(() => validateState({ ...base, stages: { motion: { choices: ["openmotion:template/alpha"] },
    delivery: { fields: { format: { source: "user", id: "cohortex:option/format-portrait" } } } } }, launch, items, rules), /cannot be combined/);
  assert.throws(() => validateState({ ...base, stages: { outline: { choices: ["openmotion:brandkit/acme"] } } }, launch, items, rules), /not an option for outline/);
  assert.throws(() => validateState({ ...base, stages: { outline: { outline: "nope" } } }, launch, items, rules), /not an outline offered/);
  assert.throws(() => validateState({ ...base, stages: { outline: { source: "agent" } } }, launch, items, rules), /Unknown source/);
  assert.throws(() => validateState({ ...base, stages: { outline: { source: "delegated" } } }, launch, items, rules), /Unknown source/);
  assert.doesNotThrow(() => validateState({ ...base, stages: { motion: { choices: ["openmotion:template/alpha"] },
    delivery: { fields: { format: { source: "user", id: "cohortex:option/format-landscape" } } } } }, launch, items, rules));

  // A result-first opening does not open a process; it is dropped while the fitting one stays.
  const walk = validateState({ ...base, stages: { outline: { outline: "plan-walk", choices: [RESULT_FIRST, QUESTION_FIRST] },
    evidence: { for: "plan-walk", sections: { ask: [TERMINAL] } },
    delivery: { fields: { duration: { source: "user", length: "plan-walk-length-1" } } } } }, launch, items, rules);
  assert.deepEqual(walk.stages.outline.choices, [QUESTION_FIRST]);
  assert.deepEqual(walk.stages.evidence.sections, { ask: [TERMINAL] });
  assert.equal(walk.stages.delivery.fields.duration.length, "plan-walk-length-1");
  assert.throws(() => validateState({ ...base, stages: { outline: { outline: "plan-walk" },
    evidence: { for: "plan-walk", sections: { ask: [CODE] } } } }, launch, items, rules), /not offered for "The request"/);
  // Switching to the argument outline clears the evidence and length chosen for the process outline.
  const why = validateState({ ...walk, stages: { ...walk.stages, outline: { outline: "plan-why", choices: [QUESTION_FIRST] } } }, launch, items, rules);
  assert.deepEqual(why.stages.evidence, { for: "plan-why", sections: {} });
  assert.equal(why.stages.delivery.fields.duration, undefined);
  assert.deepEqual(why.stages.outline.choices, []);
});

test("the brief keeps each decision's source, the chosen outline and its evidence, and carries settled stages unchanged", (t) => {
  const { items } = fixtureHome(t);
  const paced = outlinesFor([{ label: "Terminal take", seconds: 12.4, section: "ask" }, { label: "Narration", words: 37, section: "plan" }]);
  paced[0].lengths[0].recommended = true;
  const launch = validateLaunch(launchFor({ context: contextFor({ paces: [{ voice: "Ada", wordsPerSecond: 2 }] }),
    stages: { ...launchFor().stages, outline: { ...launchFor().stages.outline, outlines: paced } } }), items);
  const audio = { voice: { source: "user", id: "cohortex:option/voice-named", value: "Ada" },
    narration: { source: "user", id: "cohortex:option/narration-steady" },
    music: { source: "user", id: "cohortex:option/music-supplied", measured: { path: "/m/bed.wav", seconds: 61.2, lufs: -18, truePeak: -2 } },
    rhythm: { source: "user", id: "cohortex:option/rhythm-follow-narration" }, sound: { source: "user", id: "cohortex:option/sound-none" },
    mix: { source: "user", id: "cohortex:option/mix-narration-forward" } };
  const state = validateState({ launch: "hash", stages: {
    outline: { source: "user", outline: "plan-walk", choices: [QUESTION_FIRST] },
    visual: { source: "user", choices: ["openmotion:brandkit/acme"], custom: "Keep it quiet" },
    evidence: { source: "user", for: "plan-walk", sections: { ask: [TERMINAL], plan: [TERMINAL, CODE] } },
    motion: { source: "user", choices: ["openmotion:template/alpha", "openmotion:component/wipe-left", "openmotion:component/dual-wipe"] },
    audio: { fields: audio },
    delivery: { fields: { duration: { source: "user", length: "plan-walk-length-1" }, format: { source: "user", id: "cohortex:option/format-landscape" },
      viewing: { source: "user", id: "cohortex:option/viewing-sound-on" } } },
  } }, launch, items, rules);
  const library = { repository: "https://github.com/nexu-io/openmotion", commit: COMMIT, manifest: { catalogVersion: "0.9.7" } };
  const { brief } = compileBrief(launch, state, items, { library });
  assert.equal(brief.contract, "cohortex.creative-brief/1");
  assert.equal(brief.revision, 1);
  assert.equal(brief.shape, "process");
  assert.equal(brief.whole, launch.context.whole);
  assert.equal(brief.startsFrom, launch.context.startsFrom);
  assert.equal(brief.decisions.outline.outline.id, "plan-walk");
  assert.deepEqual(brief.decisions.outline.choices, [{ id: QUESTION_FIRST, recommended: true }]);
  assert.deepEqual(brief.decisions.evidence.sections, [
    { id: "ask", heading: "The request", choices: [{ id: TERMINAL }] },
    { id: "plan", heading: "The plan", choices: [{ id: TERMINAL }, { id: CODE }] }]);
  assert.equal(brief.decisions.audio.voice.name, "Ada");
  assert.equal(brief.decisions.audio.music.measured.seconds, 61.2);
  // 12.4 s rounds to 12, 37 words at Ada's measured 2 words per second rounds to 19; the total is their sum.
  const length = brief.decisions.delivery.duration.length;
  assert.deepEqual(length.parts.map((part) => part.seconds), [12, 19]);
  assert.equal(length.label, "31 s, narration timed at Ada's measured pace");
  assert.equal(brief.decisions.delivery.duration.recommended, true);
  assert.ok(!JSON.stringify(brief).includes("delegated"));
  const references = Object.fromEntries(brief.references.map((entry) => [entry.id, entry]));
  assert.equal(references["openmotion:brandkit/acme"].use, "apply-palette-type");
  assert.equal(references["openmotion:template/alpha"].version, `0.9.7@${COMMIT.slice(0, 12)}`);
  assert.equal(references["openmotion:component/wipe-left"].license, "Apache-2.0");
  assert.equal(references["openmotion:component/dual-wipe"].license, "Apache-2.0 AND MIT");
  assert.ok(brief.summary.every((line) => line.text && line.source), JSON.stringify(brief.summary));
  assert.throws(() => compileBrief(launch, { stages: { ...state.stages, outline: {} } }, items), /Still undecided: outline/);
  assert.throws(() => compileBrief(launch, { stages: { ...state.stages, evidence: { for: "plan-walk", sections: { ask: [TERMINAL] } } } }, items),
    /Still undecided: evidence for "The plan"/);
  const { mix, ...untouchedMix } = audio;
  const noMix = validateState({ launch: "hash", stages: { ...state.stages, audio: { fields: untouchedMix } } }, launch, items, rules);
  assert.throws(() => compileBrief(launch, noMix, items), /Still undecided: audio\.mix\. Choose an option or write your own\./);

  // A voice with no recorded pace is timed at the measured voice's pace, and the label names whose pace that is.
  const unmeasured = validateState({ launch: "hash", stages: { ...state.stages,
    audio: { fields: { ...audio, voice: { source: "user", id: "cohortex:option/voice-named", value: "Brook" } } } } }, launch, items, rules);
  const borrowed = compileBrief(launch, unmeasured, items).brief.decisions.delivery.duration.length;
  assert.deepEqual(borrowed.parts.map((part) => part.seconds), [12, 19]);
  assert.equal(borrowed.label, "31 s, narration timed at Ada's measured pace");
  assert.throws(() => validateLaunch(launchFor({ stages: { ...launchFor().stages, outline: { outlines: [{ ...paced[0],
    lengths: [{ covers: "Everything", parts: [] }] }] } } }), items), /lists no parts/);
  assert.throws(() => validateLaunch(launchFor({ stages: { ...launchFor().stages, outline: { outlines: paced } } }), items),
    /needs a measured pace/);
  assert.throws(() => validateState({ launch: "hash", stages: { delivery: { fields: { duration: { source: "user", length: "plan-walk-length-9" } } } } },
    launch, items, rules), /not a length option/);

  // Reopen only Motion: every other stage is settled from the previous brief and comes back unchanged.
  const kept = ["outline", "visual", "evidence", "audio", "delivery"];
  const reopen = launchFor({ previous: "dry-run.brief.json", context: launch.context, stages: { ...Object.fromEntries(kept
    .map((stage) => [stage, { status: "settled", source: brief.decisions[stage].source, decision: brief.decisions[stage] }])), motion: launchFor().stages.motion } });
  const reopened = validateLaunch(reopen, items);
  const next = validateState({ launch: "hash2", stages: { ...Object.fromEntries(kept.map((stage) => [stage, { settled: true }])),
    motion: { source: "user", choices: ["openmotion:template/alpha"] } } }, reopened, items, rules);
  const second = compileBrief(reopened, next, items, { previous: brief, library }).brief;
  assert.equal(second.revision, 2);
  for (const stage of kept) assert.deepEqual(second.decisions[stage], brief.decisions[stage], stage);
  assert.deepEqual(second.decisions.motion.choices, [{ id: "openmotion:template/alpha" }]);

  // A brief written before the outline stage recorded it as story; settling the outline from that brief carries the story over.
  const legacy = { ...brief, decisions: { ...brief.decisions, story: { source: "user", choices: [{ id: QUESTION_FIRST }] } } };
  delete legacy.decisions.outline;
  const fromStory = launchFor({ previous: "dry-run.brief.json", context: launch.context,
    stages: { ...Object.fromEntries(kept.filter((stage) => stage !== "outline")
      .map((stage) => [stage, { status: "settled", source: brief.decisions[stage].source, decision: brief.decisions[stage] }])),
    outline: { status: "settled", source: "user", value: "As in the previous brief" }, motion: launchFor().stages.motion } });
  const fromStoryLaunch = validateLaunch(fromStory, items);
  const third = compileBrief(fromStoryLaunch, validateState({ launch: "hash3", stages: { ...Object.fromEntries(kept.map((stage) => [stage, { settled: true }])),
    motion: { source: "user", choices: ["openmotion:template/alpha"] } } }, fromStoryLaunch, items, rules), items, { previous: legacy, library }).brief;
  assert.deepEqual(third.decisions.outline, legacy.decisions.story);
});

function call(port, path, { host = `127.0.0.1:${port}`, method = "GET", body, cookie } = {}) {
  return new Promise((done, fail) => {
    const req = request({ host: "127.0.0.1", port, path, method, headers: { host, ...(cookie ? { cookie } : {}),
      ...(body ? { "content-type": "application/json" } : {}) } }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => done({ status: res.statusCode, headers: res.headers, json: JSON.parse(Buffer.concat(chunks).toString("utf8") || "null") }));
    });
    req.on("error", fail);
    req.end(body ? JSON.stringify(body) : undefined);
  });
}

// The spec-site server authenticates people and tells the extension whether the caller owns the review. This stand-in
// grants ownership to requests carrying the owner cookie.
async function serveSession(t, launchPath, home, store) {
  const handler = creativeHandler(await openSession({ launch: launchPath, home }), { store });
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    if (!url.pathname.startsWith(PREFIX)) { res.writeHead(404); return res.end(); }
    handler.handle(req, res, url, { write: req.headers.cookie === "owner=1" });
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const close = () => new Promise((done) => server.close(done));
  t.after(close);
  return { port: server.address().port, close };
}

test("only the owner changes picks; state survives a restart and the brief is written once", async (t) => {
  const { home } = fixtureHome(t);
  const dir = mkdtempSync(join(tmpdir(), "cohortex-wizard-film-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const launchPath = join(dir, "dry-run.launch.json");
  const store = join(dir, "dry-run.review");
  mkdirSync(store);
  writeFileSync(launchPath, JSON.stringify(launchFor({ stages: { ...launchFor().stages,
    visual: { status: "settled", value: "House style", source: "request" }, evidence: { status: "settled", value: "Terminal", source: "request" },
    motion: { status: "settled", value: "Calm", source: "request" }, audio: { status: "settled", value: "No audio", source: "request" },
    delivery: { status: "settled", value: "60 s landscape", source: "request" } } })));
  const first = await serveSession(t, launchPath, home, store);
  const session = await call(first.port, `${PREFIX}api/session`);
  assert.equal(session.status, 200);
  assert.equal(session.json.write, false);
  const state = { ...session.json.state, stages: { ...session.json.state.stages,
    outline: { source: "user", outline: "plan-walk", choices: [QUESTION_FIRST] } } };
  assert.equal((await call(first.port, `${PREFIX}api/state`, { method: "PUT", body: state })).status, 403);
  assert.equal((await call(first.port, `${PREFIX}api/complete`, { method: "POST", body: {} })).status, 403);
  assert.equal((await call(first.port, `${PREFIX}api/state`, { method: "PUT", body: state, cookie: "owner=1" })).status, 200);
  await first.close();

  const second = await serveSession(t, launchPath, home, store);
  const resumed = await call(second.port, `${PREFIX}api/session`, { cookie: "owner=1" });
  assert.equal(resumed.json.write, true);
  assert.deepEqual(resumed.json.state.stages.outline.choices, [QUESTION_FIRST]);
  const done = await call(second.port, `${PREFIX}api/complete`, { method: "POST", body: {}, cookie: "owner=1" });
  assert.equal(done.status, 200, JSON.stringify(done.json));
  assert.equal(done.json.revision, 1);
  assert.ok(Array.isArray(done.json.summary) && done.json.summary.length);
  const brief = JSON.parse(readFileSync(join(dir, "dry-run.brief.json"), "utf8"));
  assert.equal(brief.decisions.outline.outline.id, "plan-walk");
  assert.deepEqual(brief.decisions.outline.choices, [{ id: QUESTION_FIRST, recommended: true }]);
  assert.equal(brief.decisions.visual.source, "request");
  assert.equal(JSON.parse(readFileSync(join(store, "closed.json"), "utf8")).revision, 1);
  assert.equal((await call(second.port, `${PREFIX}api/complete`, { method: "POST", body: {}, cookie: "owner=1" })).status, 409);
  assert.equal((await call(second.port, `${PREFIX}api/state`, { method: "PUT", body: state, cookie: "owner=1" })).status, 409);
});

test("a supplied track is measured for length, loudness and true peak", { skip: spawnSync("ffmpeg", ["-version"]).status !== 0 && "ffmpeg is not installed" }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "cohortex-wizard-track-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const track = join(dir, "bed.wav");
  assert.equal(spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-af", "volume=-12dB", track]).status, 0);
  const measured = await measureTrack(track);
  assert.ok(Math.abs(measured.seconds - 3) < 0.1, JSON.stringify(measured));
  assert.ok(Number.isFinite(measured.lufs) && measured.lufs < -10, JSON.stringify(measured));
  assert.ok(Number.isFinite(measured.truePeak) && measured.truePeak < 0, JSON.stringify(measured));
  await assert.rejects(measureTrack("relative.wav"), /full path/);
  await assert.rejects(measureTrack(join(dir, "notes.txt")), /audio file/);
});

test("the installer copies exactly the shipped wizard files", async (t) => {
  const { installWizard } = await import("../lib/publish.js");
  const home = mkdtempSync(join(tmpdir(), "cohortex-wizard-install-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  put(home, ".cohortex/creative-wizard/stale.mjs", "old");
  const server = installWizard(home);
  const target = dirname(server);
  assert.ok(existsSync(server));
  assert.ok(existsSync(join(target, "catalog.mjs")));
  assert.ok(existsSync(join(target, "data", "classification.json")));
  assert.ok(!existsSync(join(target, "stale.mjs")));
  assert.ok(!existsSync(join(target, "web")));
  assert.ok(JSON.parse(readFileSync(join(target, "version.json"), "utf8")).version);
});
