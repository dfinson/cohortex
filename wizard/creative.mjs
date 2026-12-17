// The creative direction wizard as a spec-site extension. The spec-site server (templates/spec-site/serve.mjs) loads it
// through SPEC_EXTENSION and hands it every request under /_creative/ with the identity it decided: the owner changes
// picks and completes the brief, reviewers read the direction and comment on it. It keeps every change in a state file,
// writes the creative brief on completion. Only an explicit owner request generates a paid music sample.
import { createHash, randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, extname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MAX_MEDIA, MEDIA_FILE, PLAYABLE, STAGES, VISUAL_ROLES, conflictBetween, libraryInfo, loadClassification, loadShowcase, readItems, safePath, searchItems } from "./library.mjs";

export const LAUNCH_CONTRACT = "cohortex.creative-wizard.launch/1";
export const BRIEF_CONTRACT = "cohortex.creative-brief/1";
export const SOURCES = ["user", "remembered", "request"];
// The orders an explanation can take, from skills/reasoning-first-writing. Every outline names one.
export const SHAPES = ["process", "system", "concept", "argument", "comparison", "finding", "incident", "proposal", "defect"];
const FIELD_STAGES = ["audio", "delivery"];
const ELEVEN_MUSIC = "cohortex:option/music-eleven";
const SUNO = "cohortex:option/music-suno";
const MAX_BODY = 256 * 1024;
const MAX_TEXT = 2000;
const FILM = /^[a-z0-9][a-z0-9-]{0,63}$/;
const KEY = /^[a-z0-9][a-z0-9-]{0,39}$/;
const here = dirname(fileURLToPath(import.meta.url));
const publicDir = join(here, "public");

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg",
  ".svg": "image/svg+xml", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".m4a": "audio/mp4",
  ".mp4": "video/mp4", ".webm": "video/webm", ".gif": "image/gif", ".jpeg": "image/jpeg",
};
// Library demos and examples run sandboxed with an opaque origin, offline.
const SANDBOX_CSP = "sandbox allow-scripts; default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';"
  + " img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'";
const DEMO_PATH = /^library\/templates\/catalog\/motion-[a-z0-9][a-z0-9-]{0,80}\/source\/(demos|assets)\/[A-Za-z0-9._-]+$/;
const AUDIO_TYPES = { ".wav": "audio/wav", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".aac": "audio/aac", ".flac": "audio/flac",
  ".ogg": "audio/ogg", ".opus": "audio/ogg" };
const AUDIO_EXT = new Set(Object.keys(AUDIO_TYPES));
const MAX_TRACK = 200 * 1024 * 1024;

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value, max = MAX_TEXT) => typeof value === "string" && value.trim() && value.length <= max ? value.trim() : null;
const strings = (value) => Array.isArray(value) ? value.map((entry) => text(entry)).filter(Boolean).slice(0, 40) : [];
const sha = (body) => createHash("sha256").update(body).digest("hex");

function writeAtomic(path, value) {
  writeFileSync(`${path}.tmp`, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(`${path}.tmp`, path);
}

function readJsonFile(path, label) {
  try {
    if (statSync(path).size > MAX_BODY) throw new Error("too large");
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`Cannot read ${label} ${path}: ${error.message}`);
  }
}

const COLOR = /^(#[0-9a-fA-F]{3,8}|(rgb|rgba|hsl|hsla|oklch|oklab)\([0-9.,%\s/+-]+\))$/;
const FONT = /^[A-Za-z0-9 ,'"-]{1,120}$/;
const COLOR_TOKENS = ["bg", "fg", "accent", "accentOn", "surface", "border", "muted"];

// The colors and fonts research read from the subject's own sources, drawn as a specimen. Null without a background and text color.
function identitySpecimen(preference) {
  const raw = isObject(preference.tokens) ? preference.tokens : {};
  const tokens = {};
  for (const key of COLOR_TOKENS) if (typeof raw[key] === "string" && COLOR.test(raw[key].trim())) tokens[key] = raw[key].trim();
  for (const key of ["fontDisplay", "fontBody", "fontMono"]) if (typeof raw[key] === "string" && FONT.test(raw[key].trim())) tokens[key] = raw[key].trim();
  if (typeof raw.radius === "string" && /^[0-9.]{1,5}(px|rem|em)$/.test(raw.radius.trim())) tokens.radius = raw.radius.trim();
  if (!tokens.bg || !tokens.fg) return null;
  const listed = (Array.isArray(preference.swatches) ? preference.swatches : []).filter((c) => typeof c === "string" && COLOR.test(c.trim())).map((c) => c.trim());
  const swatches = (listed.length ? listed : COLOR_TOKENS.map((key) => tokens[key]).filter(Boolean)).slice(0, 8);
  return { type: "specimen", tokens, swatches };
}

// The option offered when research found identity material in the subject's own sources. Never preselected.
export function identityOption(preference) {
  return {
    id: "cohortex:option/identity-derived", source: "cohortex", kind: "option", field: "identity", name: "Derived from the subject",
    description: "Keep the colors and type the subject already uses.", category: "Identity", tags: ["identity"],
    stages: ["visual"], license: "Apache-2.0", use: "apply-palette-type", reference: null, example: identitySpecimen(preference), conflicts: [],
    derivedFrom: preference.from ?? null,
  };
}

// Validates a launch file against the contract and the installed items. Returns a normalized launch.
export function validateLaunch(launch, itemsById) {
  if (!isObject(launch) || launch.contract !== LAUNCH_CONTRACT) throw new Error(`The launch file must declare contract ${LAUNCH_CONTRACT}.`);
  if (typeof launch.film !== "string" || !FILM.test(launch.film)) throw new Error("The launch film must be a short lowercase name.");
  const context = isObject(launch.context) ? launch.context : {};
  // The frame every film is built from: the order the explanation takes, where the viewer starts and the whole idea.
  const shape = typeof context.shape === "string" ? context.shape.trim().toLowerCase() : "";
  if (!SHAPES.includes(shape)) throw new Error(`context.shape must name the order the explanation takes, one of: ${SHAPES.join(", ")}.`);
  const startsFrom = text(context.startsFrom, 300);
  if (!startsFrom) throw new Error("context.startsFrom must say where the viewer starts, such as the user typing their request.");
  const whole = text(context.whole, 600);
  if (!whole) throw new Error("context.whole must state the whole idea in a sentence or two, before any part of it.");
  const preferences = (Array.isArray(context.preferences) ? context.preferences : []).filter(isObject).map((pref) => {
    // Remembered preferences recorded before the outline stage existed name it story.
    const stage = pref.stage === "story" ? "outline" : pref.stage;
    if (!STAGES.includes(stage)) throw new Error(`Unknown preference stage: ${JSON.stringify(pref.stage)}`);
    if (!["remembered", "subject", "request", "unavailable"].includes(pref.source)) throw new Error(`Unknown preference source: ${JSON.stringify(pref.source)}`);
    const value = pref.source === "unavailable" ? null : text(pref.value);
    if (pref.source !== "unavailable" && !value) throw new Error(`Preference ${stage}.${pref.field ?? ""} needs a value.`);
    return { stage, field: text(pref.field, 40), value, source: pref.source, from: text(pref.from, 300) };
  }).filter((pref) => pref.stage !== "audio" || pref.field !== "rhythm");
  // Each voice's pace as measured on earlier films. Narration drafted as words is timed at one of these.
  const paces = (Array.isArray(context.paces) ? context.paces : []).filter(isObject).map((pace) => {
    const voice = text(pace.voice, 300);
    const wordsPerSecond = Number(pace.wordsPerSecond);
    if (!voice || !Number.isFinite(wordsPerSecond) || wordsPerSecond <= 0) throw new Error("Each pace needs a voice and its measured words per second.");
    return { voice, wordsPerSecond, from: text(pace.from, 300) };
  });
  // Music tracks the user supplied with the request; the wizard measures them and plays them back.
  const tracks = (Array.isArray(context.tracks) ? context.tracks : []).map((path) => {
    if (typeof path !== "string" || !isAbsolute(path) || !AUDIO_EXT.has(extname(path).toLowerCase())) {
      throw new Error(`Each track must be the full path of an audio file: ${JSON.stringify(path)}`);
    }
    return path;
  });
  const musicDirection = text(context.musicDirection, 500);
  if (context.musicDirection != null && !musicDirection) throw new Error("Give context.musicDirection 1 to 500 characters.");
  const normalized = {
    contract: LAUNCH_CONTRACT, film: launch.film,
    context: {
      title: text(context.title, 80) ?? "",
      intent: text(context.intent) ?? "", subject: text(context.subject) ?? "", audience: text(context.audience) ?? "",
      shape, startsFrom, whole,
      objectives: strings(context.objectives), scope: text(context.scope) ?? "", evidence: strings(context.evidence),
      constraints: strings(context.constraints), preferences, paces, tracks, musicDirection,
    },
    stages: {}, previous: text(launch.previous, 1000),
  };
  const identity = preferences.find((pref) => pref.stage === "visual" && pref.field === "identity" && pref.source === "subject");
  const raw = isObject(launch.stages) ? launch.stages : {};
  if ("story" in raw) throw new Error("The story stage is now outline: offer outlines of the film and the openings that fit their shape under stages.outline.");
  for (const stage of Object.keys(raw)) if (!STAGES.includes(stage)) throw new Error(`Unknown stage: ${JSON.stringify(stage)}`);
  for (const stage of STAGES) {
    const entry = raw[stage];
    if (entry?.status === "settled") {
      const value = text(entry.value);
      if (!value && !isObject(entry.decision)) throw new Error(`Settled stage ${stage} needs a value.`);
      const source = entry.source ?? entry.decision?.source ?? (isObject(entry.decision) ? "user" : "request");
      if (source === "subject") {
        throw new Error(`Stage ${stage} cannot be settled by something found in the subject; offer it as an option for the user to pick.`);
      }
      if (!SOURCES.includes(source)) throw new Error(`Settled stage ${stage} has an unknown source: ${JSON.stringify(source)}`);
      normalized.stages[stage] = { status: "settled", value, source, decision: isObject(entry.decision) ? entry.decision : null };
      // A settled outline carries its sections when it has them, so evidence and lengths still follow it.
      if (stage === "outline") {
        const outline = entry.outline ?? entry.decision?.outline;
        normalized.stages[stage].outline = isObject(outline) ? validateOutline(outline) : null;
      }
      if (stage === "delivery" && entry.lengths !== undefined) throw new Error(LENGTHS_MOVED);
      continue;
    }
    const outlines = stage === "outline" ? validateOutlines(entry?.outlines) : null;
    // An opening must fit the order of at least one outline on offer.
    const shapes = outlines ? new Set([shape, ...outlines.map((outline) => outline.shape)]) : null;
    const options = [];
    for (const option of Array.isArray(entry?.options) ? entry.options : []) {
      const item = itemsById.get(option?.id);
      if (!item) throw new Error(`Unknown option for ${stage}: ${JSON.stringify(option?.id)}`);
      if (!item.stages?.includes(stage)) throw new Error(`${option.id} does not belong to ${stage}.`);
      if (shapes && !(item.shapes ?? []).some((fit) => shapes.has(fit))) {
        throw new Error(`${option.id} does not open a ${[...shapes].join(" or ")} explanation.`);
      }
      // A shortlisted direction must be seen, not only described; options without a preview stay in the library browser.
      if (!item.example && !(item.field && FIELD_STAGES.includes(stage))) throw new Error(`${option.id} has no preview, so it cannot be shortlisted for ${stage}.`);
      if (stage === "visual" && VISUAL_ROLES[item.kind] === "direction" && !PLAYABLE.includes(item.example?.type)) {
        throw new Error(`${option.id} is a film example without a playable preview, so it cannot be shortlisted for visual.`);
      }
      if (options.some((seen) => seen.id === item.id)) continue;
      options.push({ id: item.id, reason: text(option.reason, 300) ?? "", recommended: option.recommended === true });
    }
    // Offered only when its specimen can be drawn from the subject's own colors and fonts.
    if (stage === "visual" && identity && itemsById.get("cohortex:option/identity-derived")?.example && !options.some((option) => option.id === "cohortex:option/identity-derived")) {
      options.push({ id: "cohortex:option/identity-derived", reason: identity.from ? `${identity.value} (read from ${identity.from})` : identity.value, recommended: false });
    }
    // A decision is asked only between two or more genuinely different options; one option is settled, not asked.
    // The look is chosen between film examples; colours and type, the subject's identity and scene elements only modify it.
    if (stage === "visual") {
      const films = options.filter((option) => VISUAL_ROLES[itemsById.get(option.id).kind] === "direction").length;
      if (films < 2) {
        throw new Error(`The visual stage offers ${films} film example${films === 1 ? "" : "s"}. Offer at least two templates or creative skills with playable previews; colours and type and scene elements do not count.`);
      }
    } else if (!outlines && !FIELD_STAGES.includes(stage) && stage !== "evidence" && options.length < 2) {
      throw new Error(`The ${stage} stage offers ${options.length} option${options.length === 1 ? "" : "s"}. Offer at least two genuinely different options, or settle the stage.`);
    }
    normalized.stages[stage] = { status: "open", options };
    if (outlines) {
      if (outlines.length < 2) throw new Error("An open outline stage needs at least two genuinely different outlines. With one, settle the stage with it.");
      normalized.stages[stage].outlines = outlines;
    }
    if (FIELD_STAGES.includes(stage)) normalized.stages[stage].fieldReasons = validateFieldReasons(entry?.fieldReasons, stage, itemsById);
    if (stage === "delivery" && entry?.lengths !== undefined) throw new Error(LENGTHS_MOVED);
  }
  // Each section shows evidence from the one pool offered in the evidence stage, where its preview is authored once.
  if (normalized.stages.evidence.status === "open") {
    const pool = new Set(normalized.stages.evidence.options.map((option) => option.id));
    for (const outline of outlinesOf(normalized)) for (const section of outline.sections) for (const id of section.evidence) {
      if (!pool.has(id)) throw new Error(`Section "${section.heading}" of ${outline.title} shows ${JSON.stringify(id)}, which is not among the evidence options.`);
    }
  }
  const narrated = outlinesOf(normalized).some((outline) => outline.lengths.some((option) => option.parts.some((part) => part.words)));
  if (narrated && !paces.length) {
    throw new Error("Narration drafted as words needs a measured pace: add the voice's words per second from an earlier film to context.paces, or give the part's measured seconds.");
  }
  return normalized;
}

const LENGTHS_MOVED = "Length options belong to each outline: list them under stages.outline.outlines[].lengths, each covering every section.";

// Every outline offered, or the settled one when it carries its sections.
export function outlinesOf(launch) {
  const stage = launch.stages.outline;
  return stage.outlines ?? (stage.outline ? [stage.outline] : []);
}

// The outline the film follows: the settled one, or the one the user chose. Null until there is one.
export function chosenOutline(launch, state) {
  const stage = launch.stages.outline;
  if (stage.status === "settled" && (!state || state.stages?.outline?.settled)) return stage.outline ?? null;
  const id = state?.stages?.outline?.outline;
  return (stage.outlines ?? []).find((outline) => outline.id === id) ?? null;
}

function validateOutlines(raw) {
  const outlines = (Array.isArray(raw) ? raw : []).map((outline) => validateOutline(outline));
  const ids = new Set();
  for (const outline of outlines) {
    if (ids.has(outline.id)) throw new Error(`Two outlines are named ${outline.id}.`);
    ids.add(outline.id);
  }
  return outlines;
}

// An outline is the order the film explains its subject in: the whole first, then each section with what it says
// and how it follows from the one before. Its lengths say how long each section runs, and none may drop a section.
function validateOutline(raw) {
  if (!isObject(raw)) throw new Error("Each outline must be an object.");
  const id = typeof raw.id === "string" && KEY.test(raw.id) ? raw.id : null;
  if (!id) throw new Error(`Outline ids are short lowercase names: ${JSON.stringify(raw.id)}`);
  const title = text(raw.title, 120);
  if (!title) throw new Error(`Outline ${id} needs a title.`);
  const shape = typeof raw.shape === "string" ? raw.shape.trim().toLowerCase() : "";
  if (!SHAPES.includes(shape)) throw new Error(`Outline ${id} must name its shape, one of: ${SHAPES.join(", ")}.`);
  const rawSections = Array.isArray(raw.sections) ? raw.sections : [];
  if (rawSections.length < 2) throw new Error(`Outline ${id} needs at least two sections in the order the viewer meets them.`);
  const sections = rawSections.map((section, index) => {
    const sectionId = isObject(section) && typeof section.id === "string" && KEY.test(section.id) ? section.id : null;
    if (!sectionId) throw new Error(`Section ${index + 1} of ${id} needs a short lowercase id.`);
    const heading = text(section.heading, 120);
    const says = text(section.says, 400);
    if (!heading || !says) throw new Error(`Section ${sectionId} of ${id} needs a heading and what it says.`);
    const link = text(section.link, 200);
    if (index > 0 && !link) throw new Error(`Section ${sectionId} of ${id} needs its link: how it follows from the section before.`);
    const evidence = Array.isArray(section.evidence) ? section.evidence : [];
    if (!evidence.every((entry) => typeof entry === "string")) throw new Error(`Section ${sectionId} of ${id} lists evidence by option id.`);
    return { id: sectionId, heading, says, ...(link ? { link } : {}), evidence: [...new Set(evidence)] };
  });
  const sectionIds = new Set(sections.map((section) => section.id));
  if (sectionIds.size !== sections.length) throw new Error(`Outline ${id} repeats a section id.`);
  return { id, title, shape, reason: text(raw.reason, 300) ?? "", recommended: raw.recommended === true, sections,
    lengths: validateLengths(raw.lengths, id, sections) };
}

// What each audio or delivery choice would mean for this film, written by the agent from the context packet.
function validateFieldReasons(raw, stage, itemsById) {
  const out = {};
  for (const [id, reason] of Object.entries(isObject(raw) ? raw : {})) {
    if (stage === "audio" && (id.startsWith("cohortex:option/rhythm-") || id === "cohortex:option/music-custom")) continue;
    const item = itemsById.get(id);
    if (!item?.field || !item.stages?.includes(stage)) throw new Error(`${JSON.stringify(id)} is not a ${stage} choice, so it cannot carry a reason.`);
    const value = text(reason, 300);
    if (!value) throw new Error(`The reason for ${id} must be text of at most 300 characters.`);
    out[id] = value;
  }
  return out;
}

// Length options name what the film covers and list the parts it is built from. A recording part carries its
// measured seconds; a narration part carries its drafted word count, timed at the chosen voice's measured pace.
// Parts name the section they belong to, and every option covers every section: a shorter film goes less deep in
// each section rather than leaving one out.
function validateLengths(raw, outlineId, sections) {
  const sectionIds = sections.map((section) => section.id);
  return (Array.isArray(raw) ? raw : []).map((option, index) => {
    const covers = text(option?.covers, 300);
    if (!covers) throw new Error(`Length option ${index + 1} of ${outlineId} needs to say what the film covers.`);
    const parts = Array.isArray(option.parts) ? option.parts : [];
    if (!parts.length) throw new Error(`Length option "${covers}" lists no parts, so its length cannot be worked out.`);
    const normalized = parts.map((part) => {
      const label = text(part?.label, 200);
      if (!label) throw new Error(`Every part of "${covers}" needs a label.`);
      const seconds = part.seconds ?? null;
      const words = part.words ?? null;
      if (seconds !== null && !(Number.isFinite(seconds) && seconds > 0)) throw new Error(`Part "${label}" has an invalid measured length.`);
      if (words !== null && !(Number.isInteger(words) && words > 0)) throw new Error(`Part "${label}" has an invalid word count.`);
      const section = part.section ?? null;
      if (section !== null && !sectionIds.includes(section)) throw new Error(`Part "${label}" names ${JSON.stringify(section)}, which is not a section of ${outlineId}.`);
      return { label, seconds, words, ...(section ? { section } : {}) };
    });
    const dropped = sections.filter((section) => !normalized.some((part) => part.section === section.id));
    if (dropped.length) {
      throw new Error(`Length option "${covers}" leaves out ${dropped.map((section) => `"${section.heading}"`).join(", ")}; every length covers every section.`);
    }
    return { id: `${outlineId}-length-${index + 1}`, covers, reason: text(option.reason, 300) ?? "", recommended: option.recommended === true,
      parts: normalized };
  });
}

// Works out a length option from its parts. Parts show whole seconds and the total is their sum. Narration parts
// are timed at the given measured pace, and the label names whose pace that is.
export function lengthOf(option, pace = null) {
  let total = 0;
  let words = 0;
  const parts = option.parts.map((part) => {
    if (part.words) words += part.words;
    const raw = part.seconds ?? (part.words && pace ? part.words / pace.wordsPerSecond : null);
    if (raw === null) throw new Error(`Part "${part.label}" has no measured length and no pace to time its words.`);
    const seconds = Math.max(1, Math.round(raw));
    total += seconds;
    return { label: part.label, seconds, ...(part.words ? { words: part.words } : {}), ...(part.section ? { section: part.section } : {}) };
  });
  return { covers: option.covers, parts, total, ...(words ? { pace: { voice: pace.voice, wordsPerSecond: pace.wordsPerSecond } } : {}),
    label: words ? `${total} s, narration timed at ${spokenName(pace.voice)}'s measured pace` : `${total} s` };
}

// A voice's name without the provider and model details recorded after it in parentheses.
function spokenName(voice) {
  return voice.replace(/\s*\(.*\)\s*$/, "") || voice;
}

// The measured pace for the chosen voice. When that voice has none recorded, the first measured voice's pace is
// used and named, so the length always comes from a real measurement.
export function paceFor(voice, paces) {
  if (!paces.length) return null;
  const key = voice?.trim().toLowerCase();
  return paces.find((pace) => pace.voice.trim().toLowerCase() === key) ?? paces[0];
}

// The name of the voice a field entry chooses: the user's or remembered words. An unnamed choice has no pace.
export function voiceName(entry) {
  return entry?.name || entry?.value || null;
}

// The first state for a launch: remembered and requested preferences arrive filled in with their source; an
// unavailable preference store leaves the stage open and marked; settled stages carry their value.
export function initialState(launch, launchHash) {
  const stages = {};
  for (const stage of STAGES) {
    const entry = launch.stages[stage];
    if (entry.status === "settled") { stages[stage] = { source: entry.source, value: entry.value, settled: true }; continue; }
    stages[stage] = FIELD_STAGES.includes(stage) ? { fields: {} } : { choices: [] };
  }
  for (const pref of launch.context.preferences) {
    const target = stages[pref.stage];
    if (target.settled) continue;
    if (pref.source === "unavailable") { (target.unavailable ??= []).push(pref.field ?? pref.stage); continue; }
    if (pref.source === "subject") continue;
    if (FIELD_STAGES.includes(pref.stage) && pref.field) target.fields[pref.field] = { source: pref.source, value: pref.value };
    else if (!target.custom) Object.assign(target, { source: pref.source, custom: pref.value });
  }
  const firstOpen = STAGES.findIndex((stage) => !stages[stage].settled);
  return { version: 1, launch: launchHash, step: firstOpen === -1 ? STAGES.length : firstOpen, stages };
}

// Validates a state submitted by the page. Choices must be known items of that stage, no two chosen items may
// conflict, and every value keeps a known source.
export function validateState(state, launch, itemsById, rules) {
  if (!isObject(state) || !isObject(state.stages)) throw new Error("State must be an object with stages.");
  const out = { version: 1, launch: state.launch, step: Number.isInteger(state.step) ? Math.max(0, Math.min(state.step, 20)) : 0, stages: {} };
  const chosen = [];
  const pick = (id, stage) => {
    const item = itemsById.get(id);
    if (!item || !item.stages?.includes(stage)) throw new Error(`${JSON.stringify(id)} is not an option for ${stage}.`);
    chosen.push(item);
    return item;
  };
  const outlineInput = isObject(state.stages.outline) ? state.stages.outline : {};
  const outlineId = outlineInput.outline ?? null;
  if (outlineId !== null && !outlineInput.settled && !(launch.stages.outline.outlines ?? []).some((outline) => outline.id === outlineId)) {
    throw new Error(`${JSON.stringify(outlineId)} is not an outline offered for this film.`);
  }
  const outline = chosenOutline(launch, state);
  const allLengths = outlinesOf(launch).flatMap((candidate) => candidate.lengths);
  for (const stage of STAGES) {
    const input = isObject(state.stages[stage]) ? state.stages[stage] : {};
    const settled = launch.stages[stage].status === "settled";
    const stageOut = {};
    if (Array.isArray(input.unavailable)) stageOut.unavailable = strings(input.unavailable);
    if (settled && input.settled === true) { out.stages[stage] = { source: launch.stages[stage].source, value: launch.stages[stage].value, settled: true }; continue; }
    if (input.source !== undefined && !SOURCES.includes(input.source)) throw new Error(`Unknown source for ${stage}.`);
    if (input.source) stageOut.source = input.source;
    if (input.custom !== undefined && input.custom !== null && input.custom !== "") {
      const custom = text(input.custom);
      if (!custom) throw new Error(`Custom text for ${stage} is too long.`);
      stageOut.custom = custom;
    }
    if (FIELD_STAGES.includes(stage)) {
      stageOut.fields = {};
      if (stage === "audio" && text(input.musicNote)) stageOut.musicNote = text(input.musicNote);
      for (const [field, value] of Object.entries(isObject(input.fields) ? input.fields : {})) {
        // Keep an older style note for the director, but reopen the missing source.
        if (stage === "audio" && field === "music" && value?.id === "cohortex:option/music-custom") {
          if (text(value.value)) stageOut.musicNote = text(value.value);
          continue;
        }
        // Earlier launches asked the user to time edits. Retire that field without
        // accepting a contradictory saved brief or discarding the other answers.
        if (stage === "audio" && field === "rhythm") {
          if (value?.id === "cohortex:option/rhythm-follow-music" && input.fields.music?.id === "cohortex:option/music-none") {
            throw new Error("No music and edits timed to music cannot be combined.");
          }
          continue;
        }
        if (!/^[a-z]{1,20}$/.test(field) || !isObject(value)) throw new Error(`Invalid field ${stage}.${field}.`);
        if (!SOURCES.includes(value.source)) throw new Error(`Unknown source for ${stage}.${field}.`);
        const entry = { source: value.source };
        if (value.id) {
          const item = pick(value.id, stage);
          if (item.field !== field) throw new Error(`${value.id} does not answer ${stage}.${field}.`);
          entry.id = item.id;
        }
        if (value.value !== undefined && value.value !== null && value.value !== "") {
          const custom = text(value.value);
          if (!custom) throw new Error(`Text for ${stage}.${field} is too long.`);
          entry.value = custom;
        }
        if (entry.id !== ELEVEN_MUSIC && isObject(value.measured)) entry.measured = measuredOnly(value.measured);
        if (entry.id === ELEVEN_MUSIC || (entry.id === SUNO && !entry.measured)) {
          const direction = value.direction ?? (entry.id === ELEVEN_MUSIC ? entry.value : null);
          if (direction != null && (typeof direction !== "string" || direction.length > 500)) throw new Error("Keep the music prompt to 500 characters.");
          if (direction?.trim()) entry.direction = direction.trim();
          delete entry.value;
        }
        if (value.length !== undefined && value.length !== null) {
          if (stage !== "delivery" || field !== "duration" || !allLengths.some((option) => option.id === value.length)) {
            throw new Error(`${JSON.stringify(value.length)} is not a length option for this film.`);
          }
          // A length belongs to one outline; choosing another outline leaves the length to choose again.
          if (outline?.lengths.some((option) => option.id === value.length)) entry.length = value.length;
        }
        if (!entry.id && !entry.value && !entry.length) continue;
        stageOut.fields[field] = entry;
      }
    } else if (stage === "evidence" && outline) {
      // Evidence is chosen per section of the chosen outline. Choices made for another outline are cleared.
      stageOut.for = outline.id;
      stageOut.sections = {};
      const sections = input.for === outline.id && isObject(input.sections) ? input.sections : {};
      for (const [sectionId, ids] of Object.entries(sections)) {
        const section = outline.sections.find((candidate) => candidate.id === sectionId);
        if (!section) throw new Error(`${JSON.stringify(sectionId)} is not a section of ${outline.title}.`);
        if (!Array.isArray(ids)) throw new Error(`Evidence for "${section.heading}" must be a list.`);
        const kept = [];
        for (const id of ids) {
          if (!section.evidence.includes(id)) throw new Error(`${JSON.stringify(id)} is not offered for "${section.heading}".`);
          pick(id, stage);
          if (!kept.includes(id)) kept.push(id);
        }
        if (kept.length) stageOut.sections[sectionId] = kept;
      }
    } else {
      if (stage === "outline" && outlineId !== null) stageOut.outline = outlineId;
      stageOut.choices = [];
      const before = chosen.length;
      for (const choice of Array.isArray(input.choices) ? input.choices : []) {
        const id = isObject(choice) ? choice.id : choice;
        // An opening that does not fit the chosen outline's shape is dropped when the outline changes.
        if (stage === "outline" && outline && !(itemsById.get(id)?.shapes ?? []).includes(outline.shape)) continue;
        const item = pick(id, stage);
        if (!stageOut.choices.includes(item.id)) stageOut.choices.push(item.id);
      }
      // The film opens one way, so the opening is a single pick: the latest one wins.
      if (stage === "outline" && stageOut.choices.length > 1) {
        const last = stageOut.choices.at(-1);
        chosen.splice(before, chosen.length - before, itemsById.get(last));
        stageOut.choices = [last];
      }
    }
    out.stages[stage] = stageOut;
  }
  for (let i = 0; i < chosen.length; i++) for (let j = i + 1; j < chosen.length; j++) {
    const reason = conflictBetween(chosen[i], chosen[j], rules);
    if (reason) throw new Error(`${chosen[i].name} and ${chosen[j].name} cannot be combined: ${reason}`);
  }
  return out;
}

function measuredOnly({ path, seconds, lufs, truePeak }) {
  if (typeof path !== "string" || path.length > 1000 || ![seconds, lufs, truePeak].every(Number.isFinite)) {
    throw new Error("A measured track needs its path, seconds, lufs and truePeak.");
  }
  return { path, seconds, lufs, truePeak };
}

const SOURCE_WORDS = { user: "You chose", remembered: "Remembered from your preferences", request: "From your request", only: "The only one offered", production: "Production" };

function musicDirection(launch, state, itemsById) {
  if (launch.context.musicDirection) return launch.context.musicDirection;
  const visual = [...(state.stages.visual.choices ?? []), ...(state.stages.motion.choices ?? [])];
  const tags = visual.flatMap((id) => itemsById.get(id)?.tags ?? []);
  const instruments = tags.includes("interface animation") || tags.includes("product demo")
    ? "Soft synth pulses and muted percussion"
    : "Warm piano, soft strings and light percussion";
  const energy = tags.includes("product demo") || launch.context.shape === "argument"
    ? "Build energy toward the reveal." : "Keep a steady, unhurried pace.";
  return `${instruments}. ${energy} Leave space for the narrator.`;
}

// Turns the completed state into the versioned brief. Settled stages carried from a previous brief keep that
// brief's decision unchanged, so reopening one stage replaces only that stage.
export function compileBrief(launch, state, itemsById, { previous = null, library = null } = {}) {
  const decisions = {};
  const summary = [];
  const missing = [];
  const options = (stage) => launch.stages[stage].options ?? [];
  const recommended = (stage, id) => options(stage).some((option) => option.id === id && option.recommended);
  const nameOf = (id) => {
    const item = itemsById.get(id);
    if (item?.kind === "brandkit") return `${item.name} (brand kit)`;
    if (item?.kind === "design-system") return `${item.name} (design system)`;
    return item?.name ?? id;
  };
  const chosenIds = [];
  const classification = loadClassification();
  const outline = chosenOutline(launch, state);
  for (const stage of STAGES) {
    const entry = state.stages[stage] ?? {};
    const launchStage = launch.stages[stage];
    if (entry.settled) {
      // A brief written before the outline stage existed recorded it as story; it is carried over once as the outline.
      const carried = launchStage.decision ?? previous?.decisions?.[stage] ?? (stage === "outline" ? previous?.decisions?.story : undefined);
      decisions[stage] = carried ?? { source: entry.source, value: entry.value };
      summary.push({ stage, text: entry.value ?? describeDecision(decisions[stage], nameOf, stage),
        source: carried && FIELD_STAGES.includes(stage) ? sourceLine(carried, stage) : SOURCE_WORDS[entry.source] ?? entry.source });
      collectIds(decisions[stage], chosenIds);
      continue;
    }
    if (FIELD_STAGES.includes(stage)) {
      const fields = classification.fields[stage].map((field) => field.name);
      const decision = {};
      for (const field of fields) {
        let value = entry.fields?.[field];
        // An outline with one length has nothing to ask: that length is the film's, unless the user wrote their own.
        if (!value && !entry.custom && stage === "delivery" && field === "duration" && outline?.lengths.length === 1) {
          value = { source: "only", length: outline.lengths[0].id };
        }
        if (!value) { if (!entry.custom) missing.push(`${stage}.${field}`); continue; }
        const out = { source: value.source };
        if (value.id === ELEVEN_MUSIC || (value.id === SUNO && !value.measured)) {
          out.direction = value.direction ?? musicDirection(launch, state, itemsById);
          if (entry.musicNote) out.note = entry.musicNote;
        }
        if (value.id === "cohortex:option/music-supplied" && !value.measured) { missing.push("music file"); continue; }
        if (value.id) { out.id = value.id; chosenIds.push(value.id); if (recommended(stage, value.id)) out.recommended = true; }
        const label = value.id ? nameOf(value.id) : null;
        if (value.value || label) out.value = value.value && label ? `${label}: ${value.value}` : value.value ?? label;
        if (value.measured) out.measured = value.measured;
        if (stage === "audio" && field === "voice") {
          const name = voiceName(value);
          if (name) out.name = name;
        }
        if (value.length) {
          const option = outline?.lengths.find((candidate) => candidate.id === value.length);
          if (!option) { missing.push(`${stage}.${field}`); continue; }
          out.length = lengthOf(option, paceFor(voiceName(decisions.audio?.voice), launch.context.paces));
          out.value = `${option.covers}, ${out.length.label}`;
          if (option.recommended) out.recommended = true;
        }
        decision[field] = out;
      }
      if (entry.custom) decision.custom = entry.custom;
      decisions[stage] = decision;
      summary.push({ stage, text: describeDecision(decision, nameOf, stage), source: sourceLine(decision, stage) });
      continue;
    }
    const decision = { source: entry.source ?? "user" };
    if (stage === "evidence" && outline) {
      const picked = entry.for === outline.id && isObject(entry.sections) ? entry.sections : {};
      decision.sections = outline.sections.map((section) => {
        let ids = picked[section.id] ?? [];
        // A part offered one piece of evidence shows it without asking.
        const only = !ids.length && !entry.custom && section.evidence.length === 1;
        if (only) ids = section.evidence;
        if (section.evidence.length && !ids.length && !entry.custom) missing.push(`evidence for "${section.heading}"`);
        chosenIds.push(...ids);
        return { id: section.id, heading: section.heading, ...(only ? { only: true } : {}),
          choices: ids.map((id) => (recommended(stage, id) ? { id, recommended: true } : { id })) };
      });
      if (entry.custom) decision.custom = entry.custom;
      decisions[stage] = decision;
      summary.push({ stage, text: describeDecision(decision, nameOf, stage), source: SOURCE_WORDS[decision.source] ?? decision.source });
      continue;
    }
    if (stage === "outline") {
      if (!outline && !entry.custom) { missing.push("outline"); continue; }
      if (outline) decision.outline = outline;
      // An opening is needed when an offered opening suits the chosen outline, unless the user wrote their own.
      // When exactly one suits it, that opening is the film's without asking.
      const fitting = options(stage).filter((option) => !outline || (itemsById.get(option.id)?.shapes ?? []).includes(outline.shape));
      if (fitting.length === 1 && !entry.choices?.length && !entry.custom) {
        decision.choices = [{ id: fitting[0].id, only: true, ...(fitting[0].recommended ? { recommended: true } : {}) }];
      } else if (fitting.length && !entry.choices?.length && !entry.custom) { missing.push("outline opening"); continue; }
    }
    if (entry.choices?.length) decision.choices = entry.choices.map((id) => ({
      id, ...(recommended(stage, id) ? { recommended: true } : {}),
      ...(stage === "visual" ? { role: VISUAL_ROLES[itemsById.get(id).kind] } : {}),
    }));
    if (entry.custom) decision.custom = entry.custom;
    if (stage === "visual" && !decision.custom && !decision.choices?.some((choice) => choice.role === "direction")) {
      missing.push("visual direction");
      continue;
    }
    if (!decision.outline && !decision.choices && !decision.custom) { missing.push(stage); continue; }
    decisions[stage] = decision;
    chosenIds.push(...(decision.choices ?? []).map((choice) => choice.id));
    summary.push({ stage, text: describeDecision(decision, nameOf, stage), source: SOURCE_WORDS[decision.source] ?? decision.source });
  }
  if (missing.length) throw new Error(`Still undecided: ${missing.join(", ")}. Choose an option or write your own.`);
  const references = [];
  for (const id of new Set(chosenIds)) {
    const item = itemsById.get(id);
    if (!item || item.kind === "option") continue;
    references.push({ id, version: item.commit ? `${item.version ?? ""}@${item.commit}`.replace(/^@/, "") : item.version, license: item.license,
      use: item.use, reference: item.reference ?? null });
  }
  const context = launch.context;
  return {
    brief: {
      contract: BRIEF_CONTRACT, film: launch.film, revision: (previous?.revision ?? 0) + 1,
      library: library ? { repository: library.repository, commit: library.commit, catalogVersion: library.manifest?.catalogVersion ?? null } : null,
      intent: context.intent, scope: context.scope, audience: context.audience,
      shape: outline?.shape ?? context.shape, startsFrom: context.startsFrom, whole: context.whole, objectives: context.objectives,
      constraints: context.constraints, evidence: context.evidence,
      preferences: context.preferences.map(({ stage, field, value, source, from }) => ({ stage, field, value, source, ...(from ? { from } : {}) })),
      decisions, references, summary,
    },
  };
}

function collectIds(decision, out) {
  if (!isObject(decision)) return;
  for (const choice of decision.choices ?? []) if (choice?.id) out.push(choice.id);
  for (const section of Array.isArray(decision.sections) ? decision.sections : []) {
    for (const choice of section?.choices ?? []) if (choice?.id) out.push(choice.id);
  }
  // The outline is the agent's own plan, not a library item.
  for (const [key, value] of Object.entries(decision)) if (key !== "outline" && isObject(value) && typeof value.id === "string") out.push(value.id);
}

let fieldLabels = null;
function fieldLabel(stage, key) {
  fieldLabels ??= loadClassification().fields;
  return fieldLabels[stage]?.find((field) => field.name === key)?.label ?? key;
}

function describeDecision(decision, nameOf, stage) {
  if (!decision) return "";
  if (FIELD_STAGES.includes(stage) && !decision.source) {
    const parts = Object.entries(decision).filter(([key, value]) => key !== "custom" && key !== "rhythm" && isObject(value) && value.source !== "production")
      .map(([key, value]) => `${fieldLabel(stage, key)}: ${value.value ?? nameOf(value.id)}`);
    return [decision.custom, parts.join(". ")].filter(Boolean).join(". ");
  }
  if (Array.isArray(decision.sections)) {
    const parts = decision.sections.map((section) =>
      `${section.heading}: ${section.choices?.length ? section.choices.map((choice) => nameOf(choice.id)).join(", ") : "narration only"}`);
    return [parts.join(". "), decision.custom].filter(Boolean).join(". ");
  }
  if (stage === "visual" && decision.choices?.some((choice) => choice.role)) {
    const names = (role) => decision.choices.filter((choice) => choice.role === role).map((choice) => nameOf(choice.id)).join(", ");
    const styling = names("styling");
    const elements = names("component");
    return [names("direction"), decision.custom, styling && `Styling: ${styling}`, elements && `Scene elements: ${elements}`].filter(Boolean).join(". ");
  }
  const names = (decision.choices ?? []).map((choice) => nameOf(choice.id));
  const order = isObject(decision.outline)
    ? `${decision.outline.title}: ${decision.outline.sections.map((section) => section.heading).join(", then ")}` : null;
  const opening = names.length ? `${order ? "Opening: " : ""}${names.join(", ")}` : null;
  return [order, opening, decision.custom].filter(Boolean).join(". ") || decision.value || "";
}

function sourceLine(decision, stage) {
  if (!FIELD_STAGES.includes(stage) || decision.source) return SOURCE_WORDS[decision.source] ?? decision.source;
  const bySource = new Map();
  for (const [key, value] of Object.entries(decision)) {
    if (key === "rhythm" || !isObject(value) || value.source === "production") continue;
    bySource.set(value.source, [...(bySource.get(value.source) ?? []), fieldLabel(stage, key)]);
  }
  return [...bySource].map(([source, keys]) => `${keys.join(", ")}: ${(SOURCE_WORDS[source] ?? source).toLowerCase()}`).join(". ");
}

function run(command, args) {
  return new Promise((done) => {
    execFile(command, args, { windowsHide: true, timeout: 120000, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) =>
      done({ ok: !error, stdout: String(stdout), stderr: String(stderr), error }));
  });
}

// Measures a supplied music track's length, integrated loudness and true peak with ffprobe and ffmpeg.
export async function measureTrack(path) {
  if (typeof path !== "string" || !isAbsolute(path) || path.length > 1000) throw new Error("Give the track's full path.");
  if (!AUDIO_EXT.has(extname(path).toLowerCase())) throw new Error("The track must be an audio file (wav, mp3, m4a, aac, flac, ogg or opus).");
  if (!existsSync(path) || !statSync(path).isFile()) throw new Error("The track was not found.");
  const probe = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "json", path]);
  if (!probe.ok) throw new Error("ffprobe could not read the track.");
  const seconds = Number.parseFloat(JSON.parse(probe.stdout).format?.duration);
  const loud = await run("ffmpeg", ["-hide_banner", "-nostats", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"]);
  if (!loud.ok) throw new Error("ffmpeg could not measure the track's loudness.");
  const summary = loud.stderr.slice(loud.stderr.lastIndexOf("Summary:"));
  const lufs = Number.parseFloat(/I:\s+(-?[\d.]+|-inf)\s+LUFS/.exec(summary)?.[1]);
  const truePeak = Number.parseFloat(/True peak:\s+Peak:\s+(-?[\d.]+|-inf)\s+dBFS/.exec(summary)?.[1]);
  // The existing loudness pass reports each channel's peak every 100 ms. Bin those frames for the seek bar.
  const frames = [...loud.stderr.matchAll(/FTPK:\s*([-\d.inf ]+)\s+dBFS/g)];
  const peaks = Array(Math.min(96, frames.length)).fill(0);
  frames.forEach(([, channels], i) => {
    const level = Math.max(...channels.trim().split(/\s+/).map((db) => db === "-inf" ? -Infinity : Number(db)));
    const bin = Math.floor(i * peaks.length / frames.length);
    if (Number.isFinite(level)) peaks[bin] = Math.max(peaks[bin], Math.round(100 * 10 ** (level / 20)));
  });
  return { path, seconds: Math.round(seconds * 100) / 100, lufs, truePeak, peaks };
}

const MUSIC_MODEL = "music_v2_5";
const MUSIC_CENTS_PER_MINUTE = 15; // https://elevenlabs.io/pricing/api
const SAMPLE_MS = 12000;

// Quote locally first. The approval is specific to the exact request and rate.
// A completed download survives a lost response or a failed measurement.
async function elevenMusic(dir, request, approval, measure) {
  const duration = request.music_length_ms ?? request.composition_plan.chunks.reduce((sum, c) => sum + c.duration_ms, 0);
  if (duration > 300000) throw new Error("Eleven Music supports up to five minutes per track.");
  const body = JSON.stringify(request);
  const hash = sha(body);
  const name = request.prompt ? "Sample" : "Score";
  const path = join(dir, `${name}-${hash}.mp3`);
  const cents = Math.ceil(duration * MUSIC_CENTS_PER_MINUTE / 60000);
  const lock = `${path}.pending`;
  const held = `If no generation is running, check your ElevenLabs history, then delete ${lock} to allow another request.`;
  const quote = { seconds: duration / 1000, estimatedUsd: cents / 100,
    quote: sha(`${MUSIC_CENTS_PER_MINUTE}:${hash}`), configured: Boolean(process.env.ELEVENLABS_API_KEY) };
  if (!existsSync(path)) {
    if (existsSync(lock)) quote.pending = lock;
    if (approval === undefined) return quote;
    if (approval !== quote.quote) throw new Error("The music request changed. Review the new estimate before generating.");
    if (!quote.configured) throw new Error("Set ELEVENLABS_API_KEY on the production machine and restart the wizard.");
    mkdirSync(dir, { recursive: true });
    try {
      writeFileSync(lock, "", { flag: "wx" });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      throw new Error(`This track is being generated, or an earlier request may have been charged. ${held}`);
    }
    const tmp = `${path}.part`;
    // Once the request leaves, a failure may still be billed. Only refusals ElevenLabs makes before
    // composing release the lock, so another click never repeats a purchase that may have happened.
    let uncertain = false;
    try {
      if (!existsSync(path)) {
        uncertain = true;
        const response = await fetch("https://api.elevenlabs.io/v1/music", {
          method: "POST", headers: { "Content-Type": "application/json", "xi-api-key": process.env.ELEVENLABS_API_KEY },
          body, redirect: "error", signal: AbortSignal.timeout(300000),
        });
        if (!response.ok) {
          const reason = { 401: "Check the API key.", 403: "Check Music access on your plan and key.",
            422: "Check the music direction and durations.", 429: "Check your quota and active requests." }[response.status];
          if (reason) uncertain = false;
          throw new Error(`Eleven Music returned ${response.status}. ${reason ?? "Check the request in ElevenLabs before retrying."}`);
        }
        if (!response.headers.get("content-type")?.startsWith("audio/")) throw new Error("Eleven Music did not return audio.");
        const bytes = Buffer.from(await response.arrayBuffer());
        if (!bytes.length || bytes.length > MAX_TRACK) throw new Error("Eleven Music returned an empty or oversized track.");
        writeFileSync(tmp, bytes);
        renameSync(tmp, path);
      }
    } catch (error) {
      if (!uncertain) throw error;
      writeFileSync(lock, `${new Date().toISOString()} ${error.message}\n`);
      throw new Error(`${error.message} The request may have been charged. ${held}`);
    } finally {
      rmSync(tmp, { force: true });
      if (!uncertain || existsSync(path)) rmSync(lock, { force: true });
    }
  }
  let track;
  try {
    track = measuredOnly(await measure(path));
  } catch (error) {
    throw new Error(`${error.message} The paid file is kept at ${path}; inspect it, or delete it to request a new one.`);
  }
  // The file is already paid for and cached, so a length mismatch is reported rather than hiding the track.
  const warning = Math.abs(track.seconds - quote.seconds) > 0.5
    ? `Expected ${quote.seconds} seconds, received ${track.seconds}. Check ${path} before using it.` : undefined;
  return { ...quote, track, ...(warning ? { warning } : {}) };
}

// Production runs after the wizard closes. Cues contain only musical directions
// and measured durations, never the storyboard, narration or captured media.
export async function scoreFilm(briefPath, cuesPath, approval) {
  const brief = readJsonFile(briefPath, "creative brief");
  const music = brief.decisions?.audio?.music;
  if (brief.contract !== BRIEF_CONTRACT || music?.id !== ELEVEN_MUSIC || !text(music.direction, 500)) {
    throw new Error("This brief does not specify an Eleven Music direction.");
  }
  const cues = readJsonFile(cuesPath, "music cues");
  if (!Array.isArray(cues) || !cues.length) throw new Error("Provide the timed music cues as a nonempty array.");
  const chunks = cues.map((cue, i) => {
    const style = text(cue?.style, 300);
    const ms = cue?.duration_ms;
    if (!style || !Number.isInteger(ms) || ms < 3000 || ms > 120000) {
      throw new Error(`Music cue ${i + 1} needs a style and 3000 to 120000 whole milliseconds.`);
    }
    return { text: "[Instrumental]", duration_ms: ms, positive_styles: [music.direction, "instrumental", style],
      negative_styles: ["vocals", "spoken word"] };
  });
  const dir = resolve(briefPath).replace(/(?:\.brief)?\.json$/i, "") + ".tracks";
  return elevenMusic(dir, { model_id: MUSIC_MODEL, composition_plan: { chunks } }, approval, measureTrack);
}

// Opens one wizard session for a launch file: validates it, measures its tracks and resumes a saved state.
export async function openSession({ launch: launchPath, home = homedir() }) {
  const info = libraryInfo(home);
  const classification = loadClassification();
  const rules = classification.conflicts ?? [];
  const items = readItems(info.path);
  const itemsById = new Map(items.map((item) => [item.id, item]));
  // Audio and delivery options appear as fields, so the library browser lists everything else.
  const browsable = items.filter((item) => item.kind !== "option");
  const launchFile = resolve(launchPath);
  const launchBody = readFileSync(launchFile);
  if (launchBody.length > MAX_BODY) throw new Error("The launch file is too large.");
  const raw = JSON.parse(launchBody.toString("utf8"));
  const identity = (raw.context?.preferences ?? []).find?.((pref) => pref?.stage === "visual" && pref?.field === "identity" && pref?.source === "subject");
  if (identity) itemsById.set("cohortex:option/identity-derived", identityOption(identity));
  const launch = validateLaunch(raw, itemsById);
  const peaks = new Map();
  const measure = async (path) => {
    const { peaks: bars, ...track } = await measureTrack(path);
    peaks.set(path, bars);
    return track;
  };
  launch.context.tracks = await Promise.all(launch.context.tracks.map(measure));
  // Only supplied tracks and measured local samples can be played back.
  const playable = new Set(launch.context.tracks.map((track) => track.path));
  // A stage settled from a previous brief carries its decision; show it to the user in words.
  for (const stage of STAGES) {
    const entry = launch.stages[stage];
    if (entry.status === "settled" && !entry.value) entry.value = describeDecision(entry.decision, (id) => itemsById.get(id)?.name ?? id, stage);
  }
  const base = launchFile.replace(/(\.launch)?\.json$/i, "");
  const statePath = `${base}.state.json`;
  const briefPath = `${base}.brief.json`;
  const tracksDir = `${base}.tracks`;
  const previousPath = launch.previous ? resolve(dirname(launchFile), launch.previous) : null;
  const previous = previousPath ? readJsonFile(previousPath, "previous brief") : null;
  if (previous && previous.contract !== BRIEF_CONTRACT) throw new Error("The previous brief does not use the brief contract.");
  const launchHash = sha(launchBody);
  let state = null;
  if (existsSync(statePath)) {
    const saved = readJsonFile(statePath, "saved session");
    if (saved.launch === launchHash) state = validateState(saved, launch, itemsById, rules);
  }
  state ??= initialState(launch, launchHash);
  state.launch = launchHash;
  // A track the user added in an earlier run of this launch is measured again, so it still plays after a relaunch;
  // one that is gone or no longer readable loses its stale measurement.
  for (const stage of FIELD_STAGES) {
    for (const entry of Object.values(state.stages[stage]?.fields ?? {})) {
      if (!entry.measured) continue;
      try {
        entry.measured = measuredOnly(await measure(entry.measured.path));
        playable.add(entry.measured.path);
      } catch {
        delete entry.measured;
      }
    }
  }
  writeAtomic(statePath, state);
  return { info, classification, rules, items, itemsById, browsable, launch, playable, measure, peaks, statePath, briefPath, tracksDir, previous, launchHash, state };
}

export const PREFIX = "/_creative/";

// The browser resolves the subject's CSS colors to sRGB. OpenMotion validates the
// resulting style just like a catalog sample before interpolating it into the film.
function subjectSample(item, params) {
  const t = item.example.tokens;
  const radius = t.radius ?? "0px";
  const pixels = parseFloat(radius) * (radius.endsWith("em") ? 16 : 1);
  return { name: item.name, typography: [], style: {
    background: params.get("bg"), foreground: params.get("fg"), primary: params.get("accent"),
    onPrimary: params.get("accentOn"), surface: params.get("surface"),
    headingFont: t.fontDisplay ?? t.fontBody ?? "system-ui", bodyFont: t.fontBody ?? "system-ui",
    radius: `${Math.round(pixels * 100) / 100}px`, gradient: "none",
  } };
}

// DemoFrame handles sizing. Only a visible, active card mounts this playback bridge.
const SHOWCASE_PLAYBACK = `<script>
if (window.__timelines?.main) {
  const film = window.__timelines.main;
  const playback = () => document.hidden ? film.pause() : film.repeat(-1).play();
  document.addEventListener("visibilitychange", playback);
  playback();
  parent.postMessage({ type: "openmotion:brand-preview-ready" }, "*");
}
</script></body>`;

// Serves one session's routes under PREFIX. The spec-site server decides who is asking: `write` is true for the owner
// only, so reviewers read the direction and comment on it but never change picks or complete the brief. Completing
// writes the brief, then closed.json in the review store, which ends the review for the launcher and the watcher.
export function creativeHandler(session, { store } = {}) {
  const { info, classification, rules, items, itemsById, browsable, launch, playable, statePath, briefPath, tracksDir, previous, launchHash } = session;
  // Lead each visual collection with the film's shortlist, including its own identity when offered.
  const suggested = new Set((launch.stages.visual.options ?? []).map(({ id }) => id));
  const visuals = [...Array.from(suggested, (id) => itemsById.get(id)), ...browsable.filter((item) => !suggested.has(item.id))];
  // Previews run in sandboxed frames that send no cookie, so their paths carry an unguessable segment instead.
  const token = randomBytes(24).toString("base64url");
  const assets = `${PREFIX}t/${token}/`;
  let showcase;
  const closedPath = store ? join(store, "closed.json") : null;

  const send = (res, status, body, headers = {}) => {
    const payload = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    res.writeHead(status, { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
      "Content-Type": "application/json; charset=utf-8", ...headers });
    res.end(payload);
  };
  const sendFile = (res, file, headers = {}) => {
    const type = TYPES[extname(file).toLowerCase()];
    if (!type || !existsSync(file)) return send(res, 404, { error: "Not found" });
    send(res, 200, readFileSync(file), { "Content-Type": type, ...headers });
  };
  const body = (req) => new Promise((done, fail) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => { size += chunk.length; if (size > MAX_BODY) { fail(new Error("Request too large")); req.destroy(); } else chunks.push(chunk); });
    req.on("end", () => { try { done(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); } catch { fail(new Error("Invalid JSON")); } });
    req.on("error", fail);
  });
  const itemView = (item) => item && ({
    id: item.id, kind: item.kind, source: item.source, name: item.name, description: item.description, category: item.category,
    tags: item.tags, stages: item.stages, shapes: item.shapes, field: item.field, needsText: item.needsText, needsTrack: item.needsTrack,
    license: item.license, use: item.use, version: item.version, example: item.example, format: item.format, conflicts: item.conflicts,
  });
  let finished = false;
  const completed = () => finished || Boolean(closedPath && existsSync(closedPath));

  async function handle(req, res, url, { write = false } = {}) {
    try {
      const path = url.pathname.slice(PREFIX.length - 1);
      const preview = /^\/t\/([A-Za-z0-9_-]+)\/(lib|examples|media|showcase)\/(.+)$/.exec(path);
      if (preview) {
        if (preview[1] !== token || req.method !== "GET") return send(res, 404, { error: "Not found" });
        const rel = decodeURIComponent(preview[3]);
        if (preview[2] === "showcase") {
          if (rel === "assets/gsap.min.js") {
            const { player } = await (showcase ??= loadShowcase(info.path));
            return send(res, 200, player, { "Content-Type": TYPES[".js"], "Cache-Control": "private, max-age=86400, immutable" });
          }
          const item = itemsById.get(url.searchParams.get("id"));
          if (rel !== "film" || !["specimen", "palette"].includes(item?.example?.type)) return send(res, 404, { error: "Not found" });
          const { brandShowcase, samples } = await (showcase ??= loadShowcase(info.path));
          const sample = item.id === "cohortex:option/identity-derived" ? subjectSample(item, url.searchParams) : samples.get(item.sourceId);
          if (!sample) return send(res, 404, { error: "Unknown brand sample" });
          const html = brandShowcase({ sample, fonts: [], logo: false }).replace("</body>", SHOWCASE_PLAYBACK);
          return send(res, 200, html, { "Content-Type": TYPES[".html"], "Content-Security-Policy": SANDBOX_CSP });
        }
        // Preview media verified at install, named by its sha256.
        if (preview[2] === "media") {
          if (!MEDIA_FILE.test(rel)) return send(res, 404, { error: "Not found" });
          return sendFile(res, safePath(join(info.path, ".cohortex", "media"), rel, { maxBytes: MAX_MEDIA }),
            { "Content-Security-Policy": SANDBOX_CSP, "Cache-Control": "private, max-age=86400, immutable" });
        }
        if (preview[2] === "lib") {
          if (!DEMO_PATH.test(rel)) return send(res, 404, { error: "Not found" });
          return sendFile(res, safePath(info.path, rel, { maxBytes: 8 * 1024 * 1024 }), { "Content-Security-Policy": SANDBOX_CSP });
        }
        return sendFile(res, safePath(join(publicDir, "examples"), rel, { maxBytes: 4 * 1024 * 1024 }), { "Content-Security-Policy": SANDBOX_CSP });
      }
      if (path === "/app/creative.js" || path === "/app/creative.css") return sendFile(res, join(publicDir, path.slice(5)));
      if (!["GET", "HEAD"].includes(req.method) && !write) return send(res, 403, { error: "Only the owner changes the direction. Leave a comment instead." });

      if (path === "/api/session" && req.method === "GET") {
        const options = {};
        for (const stage of STAGES) {
          const stageOptions = launch.stages[stage].options ?? [];
          options[stage] = stageOptions.map((option) => ({ ...option, item: itemView(itemsById.get(option.id)) }));
        }
        const fieldOptions = {};
        for (const stage of FIELD_STAGES) {
          fieldOptions[stage] = classification.fields[stage].filter((field) => !field.production).map((field) => ({ ...field,
            options: items.filter((item) => item.field === field.name && item.stages.includes(stage)).map(itemView) }));
        }
        return send(res, 200, {
          film: launch.film, context: launch.context, stages: Object.fromEntries(STAGES.map((stage) => [stage, {
            status: launch.stages[stage].status, value: launch.stages[stage].value ?? null, source: launch.stages[stage].source ?? null,
            decision: launch.stages[stage].decision ?? null, outlines: launch.stages[stage].outlines ?? null,
            outline: launch.stages[stage].outline ?? null,
            fieldReasons: launch.stages[stage].fieldReasons ?? {}, options: options[stage] }])),
          fields: fieldOptions, visualRoles: VISUAL_ROLES, musicDirection: musicDirection(launch, session.state, itemsById),
          conflicts: rules.map(({ name, reason }) => ({ name, reason })), state: session.state,
          revision: (previous?.revision ?? 0) + 1, assets, write, completed: completed(),
          library: { commit: info.commit, catalogVersion: info.manifest.catalogVersion },
        });
      }
      if (path === "/api/state" && req.method === "PUT") {
        if (completed()) return send(res, 409, { error: "The brief is already complete." });
        const next = validateState(await body(req), launch, itemsById, rules);
        next.launch = launchHash;
        session.state = next;
        writeAtomic(statePath, next);
        return send(res, 200, { saved: true, state: next });
      }
      if (path === "/api/search" && req.method === "GET") {
        const stage = url.searchParams.get("stage");
        if (stage && !STAGES.includes(stage)) return send(res, 400, { error: "Unknown stage" });
        const found = searchItems(stage === "visual" ? visuals : browsable, { query: url.searchParams.get("q") ?? "", stage: stage || undefined,
          kind: url.searchParams.get("kind") || undefined, role: url.searchParams.get("role") || undefined,
          limit: url.searchParams.get("limit"), offset: url.searchParams.get("offset") });
        return send(res, 200, { total: found.total, items: found.items.map(itemView) });
      }
      if (path === "/api/item" && req.method === "GET") {
        const item = itemsById.get(url.searchParams.get("id") ?? "");
        return item ? send(res, 200, itemView(item)) : send(res, 404, { error: "Unknown item" });
      }
      if (path === "/api/music-sample" && req.method === "POST") {
        if (!req.reviewUser?.owner || req.reviewUser.agent) return send(res, 403, { error: "Only the film owner can request music." });
        if (completed()) return send(res, 409, { error: "The brief is already complete." });
        const request = await body(req);
        const prompt = text(request?.direction, 500);
        if (!prompt) throw new Error("A music prompt must be 1 to 500 characters.");
        const result = await elevenMusic(tracksDir, { model_id: MUSIC_MODEL, prompt, music_length_ms: SAMPLE_MS,
          force_instrumental: true }, request.approval, session.measure);
        if (result.track) playable.add(result.track.path);
        return send(res, 200, result);
      }
      if (path === "/api/measure" && req.method === "POST") {
        const request = await body(req);
        const measured = await session.measure(request.path);
        playable.add(measured.path);
        return send(res, 200, measured);
      }
      // A track chosen with the file picker arrives as raw bytes. It is kept beside the launch file, named by its
      // content, then measured like a typed path.
      if (path === "/api/upload" && req.method === "POST") {
        const name = (url.searchParams.get("name") ?? "").split(/[\\/]/).pop();
        const ext = extname(name).toLowerCase();
        if (!AUDIO_EXT.has(ext)) return send(res, 400, { error: "The track must be an audio file (wav, mp3, m4a, aac, flac, ogg or opus)." });
        const stem = name.slice(0, -ext.length).replace(/[^A-Za-z0-9._ -]+/g, "-").trim().slice(0, 80) || "track";
        mkdirSync(tracksDir, { recursive: true });
        const tmp = join(tracksDir, `.${randomBytes(8).toString("hex")}.part`);
        const digest = createHash("sha256");
        await new Promise((done, fail) => {
          let size = 0;
          const out = createWriteStream(tmp);
          req.on("data", (chunk) => {
            size += chunk.length;
            if (size > MAX_TRACK) { req.destroy(); out.destroy(); fail(new Error("The track is larger than 200 MB.")); return; }
            digest.update(chunk);
          });
          req.on("error", fail);
          out.on("error", fail);
          out.on("finish", () => (size ? done() : fail(new Error("The file is empty."))));
          req.pipe(out);
        }).catch((error) => { rmSync(tmp, { force: true }); throw error; });
        const target = join(tracksDir, `${stem}-${digest.digest("hex").slice(0, 12)}${ext}`);
        renameSync(tmp, target);
        const measured = await session.measure(target);
        playable.add(measured.path);
        return send(res, 200, measured);
      }
      if ((path === "/api/track" || path === "/api/peaks") && req.method === "GET") {
        const track = url.searchParams.get("path") ?? "";
        if (!playable.has(track)) return send(res, 404, { error: "Not found" });
        if (path === "/api/peaks") return send(res, 200, session.peaks.get(track));
        const size = statSync(track).size;
        const headers = { "Content-Type": AUDIO_TYPES[extname(track).toLowerCase()], "Accept-Ranges": "bytes", "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff" };
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
        if (range && (range[1] || range[2])) {
          const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
          const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
          if (start > end) { res.writeHead(416, { "Content-Range": `bytes */${size}` }); return res.end(); }
          res.writeHead(206, { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1 });
          return createReadStream(track, { start, end }).pipe(res);
        }
        res.writeHead(200, { ...headers, "Content-Length": size });
        return createReadStream(track).pipe(res);
      }
      if (path === "/api/complete" && req.method === "POST") {
        if (completed()) return send(res, 409, { error: "Already completed" });
        const request = await body(req);
        if (isObject(request.state)) {
          session.state = validateState(request.state, launch, itemsById, rules);
          session.state.launch = launchHash;
          writeAtomic(statePath, session.state);
        }
        // Production decisions never become user answers or require a wizard step.
        const finalState = structuredClone(session.state);
        const audio = finalState.stages.audio;
        if (!audio.settled && !audio.custom) {
          for (const field of classification.fields.audio) {
            if (field.production) audio.fields[field.name] ??= { source: "production", value: field.production };
          }
        }
        const { brief } = compileBrief(launch, finalState, itemsById, { previous, library: info });
        writeAtomic(briefPath, brief);
        finished = true;
        if (closedPath) writeAtomic(closedPath, { time: new Date().toISOString(), quote: "Brief completed in the creative wizard", brief: briefPath, revision: brief.revision });
        return send(res, 200, { completed: true, brief: briefPath, summary: brief.summary, revision: brief.revision });
      }
      return send(res, 404, { error: "Not found" });
    } catch (error) {
      if (res.headersSent) return res.destroy();
      return send(res, /Not found|Unknown/.test(error.message) ? 404 : 400, { error: error.message });
    }
  }

  return { token, assets, closedPath, handle, selfAuthenticated: (url) => url.pathname.startsWith(assets) };
}

// The spec-site server's extension hook. Its config is the launcher's JSON {launch, home}.
export async function createExtension({ store, config }) {
  const { launch, home } = JSON.parse(config ?? "{}");
  if (!launch) throw new Error("The creative extension needs a launch file in SPEC_EXTENSION_CONFIG.");
  const session = await openSession({ launch, home: home ?? homedir() });
  const handler = creativeHandler(session, { store });
  return { prefix: PREFIX, kind: "creative-brief", selfAuthenticated: handler.selfAuthenticated, handle: handler.handle };
}

