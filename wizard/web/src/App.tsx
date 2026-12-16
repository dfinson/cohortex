import * as React from "react";
import { ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, Circle, CircleAlert, CircleDot, Loader2, MessageSquare, Pencil, Search, Send, Upload, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Empty, Input, Textarea } from "@/components/ui/misc";
import { Sheet, SheetContent } from "@/components/ui/sheet";

const STAGES = ["outline", "evidence", "visual", "motion", "audio", "delivery"] as const;
type Stage = (typeof STAGES)[number];
const FIELD_STAGES: Stage[] = ["audio", "delivery"];
const STEPS = [...STAGES, "summary"] as const;
export type Step = (typeof STEPS)[number];
// Each step is its own spec-site page, a sibling of the current one.
const pageOf = (step: Step) => `../${step}/`;

const LABEL: Record<Stage, string> = { outline: "Outline", evidence: "Evidence", visual: "Visual direction", motion: "Motion", audio: "Audio", delivery: "Delivery" };
const QUESTION: Record<Stage, string> = {
  outline: "What should the viewer understand, in what order?",
  evidence: "What should each part show?",
  visual: "How should the film look?",
  motion: "How should it move?",
  audio: "How should it sound?",
  delivery: "How will viewers watch it?",
};
const LIBRARY_NOUN: Record<Stage, string> = { outline: "opening", evidence: "evidence", visual: "visual", motion: "motion", audio: "audio", delivery: "delivery" };
// What choosing more than one option does on each stage that allows it.
const PICKS: Partial<Record<Stage, string>> = {
  evidence: "Each piece of evidence you choose for a part appears in that part.",
  visual: "Everything you choose here goes into one look: a design system or brand kit sets the colors and type, and templates, creative skills and components add to it.",
  motion: "Everything you choose here goes into the film together: templates and creative skills set how scenes move, and components add their moving parts.",
};
const KIND_WORDS: Record<string, string> = {
  template: "Template", skill: "Creative skill", brandkit: "Brand kit", "design-system": "Design system",
  component: "Component", technique: "Technique",
};
const SOURCE_WORDS: Record<string, string> = {
  user: "You chose", remembered: "Remembered from your preferences", request: "From your request", only: "The only one offered",
};

const SUPPLIED_TRACK = "cohortex:option/music-supplied";
const trackSrc = (path: string) => `/_creative/api/track?path=${encodeURIComponent(path)}`;
// An uploaded track is stored in the launch's .tracks folder with a content hash added to its name; show the name the user chose.
const fileName = (path: string) => {
  const parts = path.split(/[\\/]/);
  const name = parts.pop() ?? path;
  return parts.pop()?.endsWith(".tracks") ? name.replace(/-[0-9a-f]{12}(\.[^.]+)$/, "$1") : name;
};

// What each kind of library entry is, for users who have not met OpenMotion's or HyperFrames' terms before.
const KIND_TIPS: Record<string, string> = {
  template: "A complete OpenMotion video design, with its own scenes, look and motion. The preview is its real demo. The agent rebuilds this film in that style.",
  skill: "A written OpenMotion method or recipe for one effect or look. The preview shows what following it produces, and the agent follows the method in this film.",
  brandkit: "A real product's colours and type, collected by OpenMotion. The film borrows its palette and fonts.",
  "design-system": "A full OpenMotion style document: colours, type, spacing, corners and shadows that every scene of the film follows.",
  component: "A HyperFrames building block: working code for one animated element, such as a caption style or a transition. The agent adapts its code into the film.",
  technique: "A Cohortex method for opening the explanation or showing the evidence, such as a real terminal capture or a traced diagram. It shapes what appears on screen.",
};
const KIND_TIPS_EXTRA: Record<string, string> = {
  block: "A HyperFrames block is a whole ready-made scene, larger than a component, which is one element inside a scene.",
};
const kindTip = (item: Item) => [KIND_TIPS[item.kind], item.kind === "component" && item.category === "block" ? KIND_TIPS_EXTRA.block : null]
  .filter(Boolean).join(" ") || undefined;

type Example =
  | { type: "demo"; path: string; still?: string | null }
  | { type: "still"; path: string }
  | { type: "clip"; video: string; poster?: string | null }
  | { type: "image"; file: string }
  | { type: "palette"; style: Record<string, string>; palette: string[]; cover?: string }
  | { type: "specimen"; tokens: Record<string, string>; swatches: string[]; cover?: string }
  | { type: "swatches"; swatches: string[] }
  | { type: "script"; text: string };
type Item = {
  id: string; kind: string; source?: string; name: string; description?: string; category?: string; tags?: string[]; stages?: string[];
  field?: string; needsText?: boolean; needsTrack?: boolean; trackOptional?: boolean; license?: string; use?: string; version?: string; example?: Example | null;
  format?: string; conflicts?: { rule: string; side: number }[]; shapes?: string[];
};
type Option = { id: string; reason?: string; recommended?: boolean; item: Item | null };
type Measured = { path?: string; seconds?: number; lufs?: number; truePeak?: number };
type FieldValue = { source: string; id?: string; value?: string; measured?: Measured; length?: string };
type LengthPart = { label: string; seconds: number | null; words: number | null; section?: string };
type LengthOption = { id: string; covers: string; reason?: string; recommended?: boolean; parts: LengthPart[] };
type Section = { id: string; heading: string; says: string; link?: string; evidence: string[] };
type Outline = { id: string; title: string; shape: string; reason?: string; recommended?: boolean; sections: Section[]; lengths: LengthOption[] };
type Pace = { voice: string; wordsPerSecond: number; from?: string | null };
type StageState = {
  settled?: boolean; source?: string; value?: string; choices?: string[]; custom?: string; fields?: Record<string, FieldValue>; unavailable?: string[];
  outline?: string; for?: string; sections?: Record<string, string[]>;
};
type WizardState = { version: 1; launch: string; step: number; stages: Record<Stage, StageState> };
type Preference = { stage: string; field?: string; value?: string; source: string; from?: string };
type Session = {
  film: string;
  context: { title?: string; intent?: string; audience?: string; shape?: string; startsFrom?: string; whole?: string; preferences: Preference[]; paces?: Pace[]; tracks?: Measured[] } & Record<string, unknown>;
  stages: Record<Stage, {
    status: string; value: string | null; source: string | null; options: Option[];
    decision: Record<string, { name?: string } & Record<string, unknown>> | null;
    outlines: Outline[] | null; outline: Outline | null;
    fieldReasons?: Record<string, string>;
  }>;
  fields: Record<"audio" | "delivery", { name: string; label: string; options: Item[] }[]>;
  conflicts: { name: string; reason: string }[];
  state: WizardState;
  revision: number;
  assets: string;
  write: boolean;
  completed: boolean;
  library: { commit: string; catalogVersion?: string };
};

async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(path, {
    method: init?.method ?? "GET",
    credentials: "same-origin",
    headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error((data as { error?: string }).error ?? `Request failed (${res.status})`), { status: res.status });
  return data as T;
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Plays a demo page by posting its timeline position while the frame is on screen, looping 0 to 8 seconds.
function DemoFrame({ src, title }: { src: string; title: string }) {
  const box = React.useRef<HTMLDivElement>(null);
  const frame = React.useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = React.useState(0.25);
  const [visible, setVisible] = React.useState(false);
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const resize = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / 1280));
    const seen = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.2 });
    resize.observe(el);
    seen.observe(el);
    return () => { resize.disconnect(); seen.disconnect(); };
  }, []);
  React.useEffect(() => {
    if (!visible) return;
    const post = (time: number) => frame.current?.contentWindow?.postMessage({ type: "motion-demo:seek", time }, "*");
    if (reducedMotion()) {
      const hold = window.setInterval(() => post(4), 1000);
      return () => window.clearInterval(hold);
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      post(((now - start) / 1000) % 8);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [visible]);
  return (
    <div ref={box} className="relative aspect-video w-full overflow-hidden bg-black">
      <iframe
        ref={frame}
        src={src}
        title={`${title} example`}
        sandbox="allow-scripts"
        loading="lazy"
        tabIndex={-1}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 origin-top-left border-0"
        style={{ width: 1280, height: 720, transform: `scale(${scale})` }}
      />
    </div>
  );
}

// Plays a short preview clip only while it is on screen; with reduced motion only its poster shows.
function ClipView({ src, poster }: { src: string; poster?: string }) {
  const video = React.useRef<HTMLVideoElement>(null);
  const still = reducedMotion();
  React.useEffect(() => {
    const el = video.current;
    if (!el || still) return;
    const seen = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) el.play().catch(() => {}); else el.pause(); }, { threshold: 0.2 });
    seen.observe(el);
    return () => seen.disconnect();
  }, [still]);
  if (still && poster) return <img src={poster} alt="" loading="lazy" className="aspect-video w-full bg-black object-cover" />;
  return <video ref={video} src={src} poster={poster} muted loop playsInline preload="metadata" aria-hidden="true" className="aspect-video w-full bg-black object-cover" />;
}

function ExampleView({ item, stage, assets }: { item: Item; stage: Stage; assets: string }) {
  const ex = item.example;
  if (!ex) return null;
  const media = (file: string) => `${assets}media/${file}`;
  if (ex.type === "clip") return <ClipView src={media(ex.video)} poster={ex.poster ? media(ex.poster) : undefined} />;
  if (ex.type === "image") return <img src={media(ex.file)} alt="" loading="lazy" className="aspect-video w-full bg-black object-cover" />;
  if (ex.type === "specimen") {
    if (ex.cover) return <img src={media(ex.cover)} alt="" loading="lazy" className="aspect-video w-full bg-black object-cover" />;
    const t = ex.tokens ?? {};
    return (
      <div className="flex aspect-video w-full flex-col justify-between gap-2 p-3" style={{ background: t.bg, color: t.fg, fontFamily: t.fontBody }}>
        <p className="text-lg font-semibold leading-tight" style={{ fontFamily: t.fontDisplay }}>Headline set in this system</p>
        <div className="flex flex-1 items-stretch gap-2">
          <div className="flex flex-1 flex-col justify-between border p-2 text-xs" style={{ background: t.surface ?? t.bg, borderColor: t.border, borderRadius: t.radius, boxShadow: t.shadow }}>
            <span style={{ color: t.fg2 ?? t.fg }}>A card on its surface</span>
            <code className="text-[10px]" style={{ fontFamily: t.fontMono, color: t.muted ?? t.fg }}>render(frame)</code>
          </div>
          <span className="self-end px-2 py-1 text-xs font-medium" style={{ background: t.accent, color: t.accentOn ?? t.bg, borderRadius: t.radius }}>Accent</span>
        </div>
        <span className="flex gap-1">{(ex.swatches ?? []).map((c, i) => <span key={`${c}-${i}`} className="h-2 flex-1 rounded-sm" style={{ background: c }} />)}</span>
      </div>
    );
  }
  if (ex.type === "demo") {
    const stillFirst = (stage === "visual" || stage === "outline") && ex.still;
    if (stillFirst) return <img src={`${assets}lib/${ex.still}`} alt="" loading="lazy" className="aspect-video w-full bg-black object-cover" />;
    const src = item.kind === "technique" || ex.path.startsWith("examples/") ? `${assets}${ex.path}` : `${assets}lib/${ex.path}`;
    return <DemoFrame src={src} title={item.name} />;
  }
  if (ex.type === "still") return <img src={`${assets}lib/${ex.path}`} alt="" loading="lazy" className="aspect-video w-full bg-black object-cover" />;
  if (ex.type === "palette") {
    if (ex.cover) return <img src={media(ex.cover)} alt="" loading="lazy" className="aspect-video w-full bg-black object-cover" />;
    const s = ex.style ?? {};
    const gradient = s.gradient && s.gradient !== "none" ? s.gradient : null;
    return (
      <div className="flex aspect-video w-full flex-col justify-between p-4" style={{ background: gradient || s.background, color: s.foreground }}>
        <div>
          <p className="text-lg font-semibold leading-tight" style={{ fontFamily: s.headingFont }}>Headline in this kit</p>
          <p className="mt-1 text-sm opacity-80" style={{ fontFamily: s.bodyFont }}>Body text and captions</p>
        </div>
        <div className="flex items-end justify-between gap-2">
          <span className="rounded px-2 py-1 text-xs font-medium" style={{ background: s.primary, color: s.onPrimary, borderRadius: s.radius }}>Action</span>
          <span className="flex flex-wrap justify-end gap-1">{(ex.palette ?? []).map((c, i) => <span key={`${c}-${i}`} className="size-4 rounded-sm border border-black/20" style={{ background: c }} />)}</span>
        </div>
      </div>
    );
  }
  if (ex.type === "swatches") {
    return (
      <div className="flex aspect-video w-full flex-wrap">
        {ex.swatches.map((c, i) => <span key={`${c}-${i}`} className="min-h-8 min-w-12 flex-1" style={{ background: c }} />)}
      </div>
    );
  }
  if (ex.type === "script") {
    return (
      <ol className="flex aspect-video w-full flex-col justify-center gap-1.5 bg-secondary/60 px-4 text-sm">
        {ex.text.split("|").map((beat, i) => (
          <li key={i} className="flex gap-2"><span className="tabular-nums text-muted-foreground">{i + 1}</span><span>{beat.trim()}</span></li>
        ))}
      </ol>
    );
  }
  return null;
}

function conflictReason(a: Item | undefined, b: Item | undefined, rules: Session["conflicts"]): string | null {
  if (!a || !b || a.id === b.id) return null;
  for (const x of a.conflicts ?? []) {
    if ((b.conflicts ?? []).some((y) => y.rule === x.rule && y.side !== x.side)) return rules.find((r) => r.name === x.rule)?.reason ?? x.rule;
  }
  return null;
}

// The outline the film follows: the settled one, or the one the user chose. Null until there is one.
function outlineOf(session: Session, state: WizardState): Outline | null {
  const launch = session.stages.outline;
  if (launch.status === "settled" && state.stages.outline?.settled) return launch.outline;
  const id = state.stages.outline?.outline;
  return launch.outlines?.find((o) => o.id === id) ?? null;
}

function chosenIds(state: WizardState): string[] {
  const out: string[] = [];
  for (const stage of STAGES) {
    const s = state.stages[stage];
    if (!s || s.settled) continue;
    out.push(...(s.choices ?? []));
    for (const ids of Object.values(s.sections ?? {})) out.push(...ids);
    for (const f of Object.values(s.fields ?? {})) if (f.id) out.push(f.id);
  }
  return out;
}

// Picks in the order the wizard asks for them: stage by stage, and field by field within Audio and Delivery.
type Pick = { stage: Stage; field?: string; section?: string; id: string; rank: number };
function picksInOrder(state: WizardState, fields: Session["fields"]): Pick[] {
  const out: Pick[] = [];
  STAGES.forEach((stage, si) => {
    const s = state.stages[stage];
    if (!s || s.settled) return;
    for (const id of s.choices ?? []) out.push({ stage, id, rank: si * 100 });
    for (const [section, ids] of Object.entries(s.sections ?? {})) for (const id of ids) out.push({ stage, section, id, rank: si * 100 });
    if (FIELD_STAGES.includes(stage)) {
      const order = (fields[stage as "audio" | "delivery"] ?? []).map((f) => f.name);
      for (const [field, v] of Object.entries(s.fields ?? {})) {
        if (v.id) out.push({ stage, field, id: v.id, rank: si * 100 + 1 + Math.max(0, order.indexOf(field)) });
      }
    }
  });
  return out.sort((a, b) => a.rank - b.rank);
}

function rankOf(stage: Stage, field: string | undefined, fields: Session["fields"]): number {
  const si = STAGES.indexOf(stage);
  if (!field) return si * 100;
  return si * 100 + 1 + Math.max(0, (fields[stage as "audio" | "delivery"] ?? []).findIndex((f) => f.name === field));
}

// Drops every pick that no longer fits a pick asked before it, and says which decision reopened and why.
function reconcile(state: WizardState, known: Record<string, Item>, session: Session): { state: WizardState; notices: string[] } {
  const accepted: Item[] = [];
  const notices: string[] = [];
  const stages = { ...state.stages };
  for (const p of picksInOrder(state, session.fields)) {
    const item = known[p.id];
    if (!item) continue;
    const clash = accepted.map((other) => ({ other, reason: conflictReason(item, other, session.conflicts) })).find((c) => c.reason);
    if (!clash) { accepted.push(item); continue; }
    const s = { ...stages[p.stage] };
    if (p.field) {
      const next = { ...(s.fields ?? {}) };
      delete next[p.field];
      s.fields = next;
    } else if (p.section) {
      const next = { ...(s.sections ?? {}) };
      next[p.section] = (next[p.section] ?? []).filter((id) => id !== p.id);
      if (!next[p.section].length) delete next[p.section];
      s.sections = next;
    } else {
      s.choices = (s.choices ?? []).filter((id) => id !== p.id);
      if (!s.choices.length && !s.custom) delete s.source;
    }
    stages[p.stage] = s;
    const label = p.field ? session.fields[p.stage as "audio" | "delivery"]?.find((f) => f.name === p.field)?.label ?? p.field : LABEL[p.stage];
    notices.push(`${label} reopened: ${item.name} clashes with ${clash.other.name}. ${clash.reason}`);
  }
  return { state: { ...state, stages }, notices };
}

// Evidence, the length and the opening all depend on the outline, so a different outline reopens what no longer fits it.
function followOutline(before: WizardState, after: WizardState, session: Session, known: Record<string, Item>): { state: WizardState; notices: string[] } {
  const was = outlineOf(session, before);
  const now = outlineOf(session, after);
  if (was?.id === now?.id) return { state: after, notices: [] };
  const stages = { ...after.stages };
  const notices: string[] = [];
  const evidence = stages.evidence;
  if (evidence && !evidence.settled) {
    if (Object.keys(evidence.sections ?? {}).length) notices.push("Evidence reopened: the outline changed, so each part's evidence is chosen again.");
    const next: StageState = { ...evidence, for: now?.id, sections: {} };
    if (!next.custom) delete next.source;
    stages.evidence = next;
  }
  const delivery = stages.delivery;
  const duration = delivery?.fields?.duration;
  if (delivery && !delivery.settled && duration?.length && !now?.lengths.some((l) => l.id === duration.length)) {
    const fields = { ...delivery.fields };
    delete fields.duration;
    stages.delivery = { ...delivery, fields };
    notices.push("Length reopened: each length is built from the outline's parts.");
  }
  const outline = stages.outline;
  if (now && outline && !outline.settled && outline.choices?.length) {
    const fit = outline.choices.filter((id) => known[id]?.shapes?.includes(now.shape));
    if (fit.length < outline.choices.length) {
      stages.outline = { ...outline, choices: fit };
      notices.push(`Opening reopened: the new outline is a ${now.shape} explanation, so choose an opening made for it.`);
    }
  }
  return { state: { ...after, stages }, notices };
}

const filled = (f?: FieldValue) => Boolean(f && (f.id || f.value || f.length));

const emptyStage = (stage: Stage): StageState => (FIELD_STAGES.includes(stage) ? { fields: {} } : stage === "evidence" ? { sections: {} } : { choices: [] });

// The offered openings that suit the outline's shape. With exactly one, the film opens that way without asking.
function openingsFor(session: Session, outline: Outline) {
  return session.stages.outline.options.filter((o) => o.item?.shapes?.includes(outline.shape));
}

// The labels of the decisions in a stage that are still open. Your own words for the whole stage close it.
function openDecisions(stage: Stage, s: StageState, session: Session, outline: Outline | null): string[] {
  if (!s || s.settled || s.custom) return [];
  if (FIELD_STAGES.includes(stage)) {
    return (session.fields[stage as "audio" | "delivery"] ?? [])
      .filter((f) => !filled(s.fields?.[f.name]) && !(stage === "delivery" && f.name === "duration" && outline?.lengths.length === 1))
      .map((f) => f.label);
  }
  if (stage === "outline") {
    if (!outline) return ["the outline"];
    return openingsFor(session, outline).length > 1 && !s.choices?.length ? ["the opening"] : [];
  }
  if (stage === "evidence" && outline) {
    return outline.sections.filter((section) => section.evidence.length > 1 && !s.sections?.[section.id]?.length).map((section) => `"${section.heading}"`);
  }
  return s.choices?.length ? [] : [LABEL[stage]];
}

// Mirrors the server: whole seconds per part and a total that is their sum. Narration drafted as words is timed at a
// measured pace, which launch validation guarantees exists, and the label names whose pace that is.
function lengthOf(option: LengthOption, pace: Pace | null) {
  let total = 0;
  let words = 0;
  const parts = option.parts.map((part) => {
    if (part.words) words += part.words;
    const raw = part.seconds ?? (part.words && pace ? part.words / pace.wordsPerSecond : null);
    const seconds = raw === null ? null : Math.max(1, Math.round(raw));
    if (seconds !== null) total += seconds;
    return { label: part.label, seconds, words: part.words, section: part.section };
  });
  const timedAt = words && pace ? `Narration timed at ${spokenName(pace.voice)}'s measured pace` : null;
  return { parts, total, timedAt, label: timedAt ? `${total} s, narration timed at ${spokenName(pace.voice!)}'s measured pace` : `${total} s` };
}

// A length in words a user reads aloud: "45 seconds", "1 minute 6 seconds".
function spokenLength(total: number): string {
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (total < 60) return unit(total, "second");
  const m = Math.floor(total / 60);
  const s = total % 60;
  return s ? `${unit(m, "minute")} ${unit(s, "second")}` : unit(m, "minute");
}

// A voice's name without the provider and model details recorded after it in parentheses.
function spokenName(voice: string): string {
  return voice.replace(/\s*\(.*\)\s*$/, "") || voice;
}

function paceFor(voice: string | null, paces: Pace[] | undefined): Pace | null {
  if (!paces?.length) return null;
  const key = voice?.trim().toLowerCase();
  return paces.find((p) => p.voice.trim().toLowerCase() === key) ?? paces[0];
}

// The chosen voice's name, which selects its measured pace.
function chosenVoice(session: Session, state: WizardState): string | null {
  const audio = state.stages.audio;
  if (audio?.settled) {
    const carried = session.stages.audio.decision?.voice;
    return typeof carried?.name === "string" ? carried.name : null;
  }
  return audio?.fields?.voice?.value || null;
}

function describe(stage: Stage, s: StageState, names: (id: string) => string, session: Session, state: WizardState): string {
  if (s.settled) return s.value ?? "";
  if (FIELD_STAGES.includes(stage)) {
    const parts = (session.fields[stage as "audio" | "delivery"] ?? []).map((f) => {
      let v = s.fields?.[f.name];
      const lengths = outlineOf(session, state)?.lengths ?? [];
      if (!filled(v) && !s.custom && stage === "delivery" && f.name === "duration" && lengths.length === 1) v = { source: "only", length: lengths[0].id };
      if (!filled(v)) return s.custom ? null : `${f.label}: still open`;
      if (v!.length) {
        const option = outlineOf(session, state)?.lengths.find((o) => o.id === v!.length);
        if (option) return `${f.label}: ${option.covers}, ${lengthOf(option, paceFor(chosenVoice(session, state), session.context.paces)).label}`;
      }
      const label = v!.id ? names(v!.id) : null;
      return `${f.label}: ${label && v!.value ? `${label}, ${v!.value}` : v!.value ?? label}`;
    }).filter(Boolean);
    return [s.custom, parts.join(". ")].filter(Boolean).join(". ");
  }
  const outline = outlineOf(session, state);
  if (stage === "outline") {
    const order = outline ? `${outline.title}: ${outline.sections.map((section) => section.heading).join(", then ")}` : null;
    const only = outline && !s.choices?.length && !s.custom ? openingsFor(session, outline) : [];
    const ids = s.choices?.length ? s.choices : only.length === 1 ? [only[0].id] : [];
    const opening = ids.length ? `Opening: ${ids.map(names).join(", ")}` : null;
    return [order, opening, s.custom].filter(Boolean).join(". ");
  }
  if (stage === "evidence" && outline) {
    const parts = outline.sections.map((section) => {
      const picked = s.sections?.[section.id] ?? [];
      const ids = picked.length || s.custom || section.evidence.length !== 1 ? picked : section.evidence;
      if (ids.length) return `${section.heading}: ${ids.map(names).join(", ")}`;
      return section.evidence.length && !s.custom ? `${section.heading}: still open` : null;
    }).filter(Boolean);
    return [parts.join(". "), s.custom].filter(Boolean).join(". ");
  }
  return [(s.choices ?? []).map(names).join(", "), s.custom].filter(Boolean).join(". ");
}

function sourceLine(stage: Stage, s: StageState, fields: Session["fields"]): string {
  if (s.settled || !FIELD_STAGES.includes(stage)) {
    const picked = Boolean(s.choices?.length || s.outline || Object.keys(s.sections ?? {}).length);
    const base = SOURCE_WORDS[s.source ?? (picked || s.custom ? "user" : "")] ?? "";
    return s.custom && !s.settled && picked ? `${base}, with your words` : base;
  }
  const bySource = new Map<string, string[]>();
  for (const f of fields[stage as "audio" | "delivery"] ?? []) {
    const v = s.fields?.[f.name];
    if (!filled(v)) continue;
    bySource.set(v!.source, [...(bySource.get(v!.source) ?? []), f.label]);
  }
  const line = [...bySource].map(([src, keys]) => `${keys.join(", ")}: ${(SOURCE_WORDS[src] ?? src).toLowerCase()}`).join(". ");
  return s.custom ? [line, "With your words"].filter(Boolean).join(". ") : line;
}

function formatSeconds(seconds?: number) {
  if (seconds === undefined) return "unknown length";
  // Floor like the browser's audio player, so the card and player show the same length.
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

// Every wizard block on a page shares one session request.
let sessionRequest: Promise<Session> | null = null;
const loadSession = () => (sessionRequest ??= api<Session>("/_creative/api/session"));

export function App({ step: stepName }: { step: Step }) {
  const [session, setSession] = React.useState<Session | null>(null);
  const [state, setState] = React.useState<WizardState | null>(null);
  const [known, setKnown] = React.useState<Record<string, Item>>({});
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [done, setDone] = React.useState<{ summary: { stage: string; text: string; source: string }[] } | null>(null);
  const [completeError, setCompleteError] = React.useState<string | null>(null);
  const [completing, setCompleting] = React.useState(false);
  const [notices, setNotices] = React.useState<string[]>([]);
  const saveTimer = React.useRef<number | undefined>(undefined);
  const latest = React.useRef<WizardState | null>(null);

  const remember = React.useCallback((items: (Item | null | undefined)[]) => {
    setKnown((prev) => {
      const next = { ...prev };
      for (const item of items) if (item) next[item.id] = item;
      return next;
    });
  }, []);

  React.useEffect(() => {
    loadSession()
      .then((s) => {
        setSession(s);
        setState(s.state);
        latest.current = s.state;
        const items: Item[] = [];
        for (const stage of STAGES) for (const o of s.stages[stage].options) if (o.item) items.push(o.item);
        for (const stage of FIELD_STAGES) for (const f of s.fields[stage as "audio" | "delivery"] ?? []) items.push(...f.options);
        remember(items);
        const have = new Set(items.map((i) => i.id));
        const missing = chosenIds(s.state).filter((id) => !have.has(id));
        Promise.all(missing.map((id) => api<Item>(`/_creative/api/item?id=${encodeURIComponent(id)}`).catch(() => null))).then(remember);
      })
      .catch((e: Error) => setLoadError(e.message));
  }, [remember]);

  // A change counts as saved only once the server has it: "Saving" shows from the change, saves are sent in order,
  // and a change still waiting when the page is hidden or closed is sent with keepalive.
  const saveTicket = React.useRef(0);
  const saveChain = React.useRef<Promise<unknown>>(Promise.resolve());
  const save = React.useCallback((next: WizardState) => {
    window.clearTimeout(saveTimer.current);
    const ticket = ++saveTicket.current;
    setSaving(true);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = undefined;
      saveChain.current = saveChain.current
        .then(() => api<{ saved: boolean }>("/_creative/api/state", { method: "PUT", body: next }))
        .then(() => { if (ticket === saveTicket.current) setSaveError(null); })
        .catch((e: Error) => setSaveError(e.message))
        .finally(() => { if (ticket === saveTicket.current) setSaving(false); });
    }, 250);
  }, []);

  React.useEffect(() => {
    const flush = () => {
      if (saveTimer.current === undefined || !latest.current) return;
      window.clearTimeout(saveTimer.current);
      saveTimer.current = undefined;
      const ticket = saveTicket.current;
      void fetch("/_creative/api/state", { method: "PUT", keepalive: true, credentials: "same-origin",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(latest.current) })
        .then((res) => { if (ticket === saveTicket.current) { setSaveError(res.ok ? null : `Request failed (${res.status})`); setSaving(false); } })
        .catch(() => {});
    };
    const onVisibility = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => { window.removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", onVisibility); };
  }, []);

  // Only the owner's link can change the direction, and only until it is sent; reviewers see the same pages read-only.
  const writable = Boolean(session?.write && !session.completed && !done);
  const update = React.useCallback((fn: (draft: WizardState) => WizardState) => {
    if (!writable) return;
    setState((prev) => {
      if (!prev) return prev;
      const next = fn(prev);
      latest.current = next;
      save(next);
      return next;
    });
  }, [save, writable]);

  // A pick can make a later pick no longer fit; that later decision reopens and the reason is shown.
  const setStage = (stage: Stage, value: StageState) => {
    const base = latest.current ?? state;
    if (!base || !session) return;
    const proposed = { ...base, stages: { ...base.stages, [stage]: value } };
    const { state: cascaded, notices: changed } = followOutline(base, proposed, session, known);
    const { state: next, notices: reopened } = reconcile(cascaded, known, session);
    update(() => next);
    setNotices([...changed, ...reopened]);
  };

  if (loadError) {
    return (
      <div className="py-8">
        <p className="text-lg font-semibold">The creative wizard could not open</p>
        <p className="mt-3 text-muted-foreground">{loadError}</p>
      </div>
    );
  }
  if (!session || !state) {
    return <div className="flex items-center py-12 text-muted-foreground"><Loader2 className="mr-2 size-5 animate-spin" />Opening the creative wizard</div>;
  }

  const names = (id: string) => known[id]?.name ?? id;
  const isSkipped = (stage: Stage) => Boolean(state.stages[stage]?.settled);
  const here = STEPS.indexOf(stepName);
  const nextStep = (): Step => {
    for (let i = here + 1; i < STEPS.length; i++) if (STEPS[i] === "summary" || !isSkipped(STEPS[i] as Stage)) return STEPS[i];
    return "summary";
  };
  const prevStep = (): Step | null => {
    for (let i = here - 1; i >= 0; i--) if (!isSkipped(STEPS[i] as Stage)) return STEPS[i];
    return null;
  };
  const stepLabel = (step: Step) => (step === "summary" ? "Review and send" : LABEL[step]);
  // An option is offered only when it fits every pick asked before it; a later pick it clashes with reopens instead.
  const blockedBy = (item: Item, stage: Stage, field?: string) => {
    const rank = rankOf(stage, field, session.fields);
    for (const p of picksInOrder(state, session.fields)) {
      if (p.id === item.id || p.rank >= rank) continue;
      const reason = conflictReason(item, known[p.id], session.conflicts);
      if (reason) return reason;
    }
    return null;
  };

  const outline = outlineOf(session, state);
  const untouched = (stage: Stage) => {
    const s = state.stages[stage];
    return !s || (!s.settled && !s.custom && !s.outline && !s.choices?.length && !Object.values(s.sections ?? {}).some((ids) => ids.length)
      && !Object.values(s.fields ?? {}).some(filled));
  };
  const rows = () => STAGES.map((stage) => ({
    stage,
    text: untouched(stage) ? "Not decided yet" : describe(stage, state.stages[stage], names, session, state),
    source: untouched(stage) ? "" : sourceLine(stage, state.stages[stage], session.fields),
    open: openDecisions(stage, state.stages[stage], session, outline).length > 0,
  }));

  const sent = done || session.completed;
  const statusLine = sent ? "This direction was sent to Technical Demo and is now final."
    : !session.write ? "You are viewing the owner's choices. Comment on any part with the review tools."
    : saving ? "Saving" : saveError ? "" : "Every change is saved";

  const back = prevStep();
  const next = nextStep();
  const title = session.context.title || session.film;
  const openByStage = STAGES.map((stage) => ({ stage, labels: openDecisions(stage, state.stages[stage], session, outline) })).filter((o) => o.labels.length);
  const openCount = openByStage.reduce((n, o) => n + o.labels.length, 0);
  const openText = openByStage.map((o) => `${LABEL[o.stage]}: ${o.labels.join(", ")}`).join(". ");

  const complete = () => {
    setCompleting(true);
    setCompleteError(null);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    api<{ completed: boolean; summary: { stage: string; text: string; source: string }[] }>("/_creative/api/complete", { method: "POST", body: { state: latest.current } })
      .then((r) => setDone({ summary: r.summary }))
      .catch((e: Error & { status?: number }) => setCompleteError(e.status === 409 ? "This direction was already sent to Technical Demo." : e.message))
      .finally(() => setCompleting(false));
  };

  // Each crumb carries its stage's state as a mark, with the detail in its tooltip.
  const markOf = (step: Step): { kind: "current" | "done" | "settled" | "open" | "send"; text: string } => {
    if (step === "summary") return { kind: "send", text: sent ? "Sent" : openCount ? `${openCount} decision${openCount === 1 ? "" : "s"} left` : "Ready to send" };
    const s = state.stages[step];
    if (step === stepName) return { kind: "current", text: "Choosing now" };
    if (s?.settled) return { kind: "settled", text: `Settled: ${s.value ?? ""}` };
    const labels = openDecisions(step, s, session, outline);
    if (untouched(step)) return { kind: "open", text: "Not chosen yet" };
    if (labels.length) return { kind: "open", text: `Still open: ${labels.join(", ")}` };
    return { kind: "done", text: describe(step, s, names, session, state) };
  };
  const openLinks = openByStage.map((o, i) => (
    <React.Fragment key={o.stage}>
      {i ? (i === openByStage.length - 1 ? " and " : ", ") : null}
      <a className="underline-offset-4 hover:underline" href={pageOf(o.stage)} title={o.labels.join(", ")}>{LABEL[o.stage]}</a>
    </React.Fragment>
  ));

  const banners = (
    <>
      {notices.length ? (
        <div role="status" className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-amber-200">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <ul className="space-y-1">{notices.map((n) => <li key={n}>{n}</li>)}</ul>
        </div>
      ) : null}
      {saveError ? (
        <p role="alert" className="flex items-start gap-2 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-300"><CircleAlert className="mt-0.5 size-4 shrink-0" />Not saved: {saveError}</p>
      ) : null}
    </>
  );

  let body: React.ReactNode;
  if (stepName === "summary" && sent) {
    body = (
      <section className="space-y-5">
        <div className="flex items-center gap-3"><Check className="size-6 text-emerald-400" /><h2 className="text-2xl font-semibold">Sent to Technical Demo</h2></div>
        <p className="text-muted-foreground">The agent now writes the script for this direction.</p>
        <SummaryList rows={(done?.summary ?? null)?.map((row) => ({ stage: row.stage as Stage, text: row.text, source: row.source })) ?? rows()} />
      </section>
    );
  } else if (stepName === "summary") {
    body = (
      <section className="space-y-5">
        <h2 className="text-2xl font-semibold">Your creative direction</h2>
        <SummaryList
          rows={rows()}
          onEdit={writable ? (stage) => {
            if (state.stages[stage].settled) setStage(stage, emptyStage(stage));
            window.location.href = pageOf(stage);
          } : undefined}
        />
        {completeError ? <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-300">{completeError}</p> : null}
      </section>
    );
  } else {
    body = (
      <fieldset disabled={!writable} className="contents">
        <StageView
          stage={stepName}
          session={session}
          value={state.stages[stepName]}
          onChange={(v) => setStage(stepName, v)}
          names={names}
          known={known}
          remember={remember}
          blockedBy={blockedBy}
          state={state}
          footer={null}
        />
      </fieldset>
    );
  }

  return (
    <div className="mx-auto min-h-screen max-w-6xl space-y-6 px-4 py-6 md:px-6">
      <header className="review-ui space-y-3 border-b pb-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">Creative direction</p>
            <h1 className="text-lg font-semibold leading-snug">{title}</h1>
          </div>
          <div className="page-tools flex flex-wrap items-center gap-3 text-sm">
            <ShareHost />
            <a className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" href="../annotations/">All comments</a>
          </div>
        </div>
        <nav aria-label="Wizard stages" className="scroll-thin -mx-1 overflow-x-auto px-1 pb-1">
          <ol className="flex min-w-max items-center gap-1">
            {STEPS.map((step, i) => {
              const current = step === stepName;
              const mark = markOf(step);
              return (
                <li key={step} className="flex items-center gap-1">
                  {i ? <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" /> : null}
                  <a
                    href={pageOf(step)}
                    aria-current={current ? "step" : undefined}
                    title={mark.text}
                    className={cn("tap flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-sm transition-colors",
                      current ? "border-primary bg-primary/10 font-medium" : "border-transparent hover:bg-accent")}
                  >
                    <StepMark kind={mark.kind} />
                    {stepLabel(step)}
                    {mark.kind === "settled" ? <span className="text-xs text-muted-foreground">Settled</span> : null}
                    <span className="sr-only">: {mark.text}</span>
                  </a>
                </li>
              );
            })}
          </ol>
        </nav>
      </header>

      <main className="min-w-0 space-y-6 pb-44 sm:pb-28">
        {banners}
        {body}
      </main>

      <div className="wizard-tray review-ui">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 md:px-6">
          <div className="min-w-0 flex-1 text-sm">
            {sent ? <p className="font-medium text-emerald-300">Sent to Technical Demo</p>
              : openCount ? <p><span className="font-medium text-amber-300">{openCount} decision{openCount === 1 ? "" : "s"} left</span> in {openLinks}</p>
              : <p className="font-medium text-emerald-300">Every decision is made</p>}
            <p className="text-xs text-muted-foreground" aria-live="polite">{statusLine}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CommentsButton />
            {back ? <Button asChild variant="outline"><a href={pageOf(back)}><ArrowLeft />Back: {stepLabel(back)}</a></Button> : null}
            {stepName !== "summary" ? (
              <>
                {next !== "summary" ? <Button asChild variant="secondary"><a href={pageOf("summary")}><Send />Review and send</a></Button> : null}
                <Button asChild><a href={pageOf(next)}>Next: {stepLabel(next)}<ArrowRight /></a></Button>
              </>
            ) : writable ? (
              <Button
                onClick={complete}
                reason={openText ? `Still undecided: ${openText}. Choose an option or write your own.` : completing ? "Sending" : null}
              >
                {completing ? <Loader2 className="animate-spin" /> : <Check />}Complete and send to Technical Demo
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

function StepMark({ kind }: { kind: "current" | "done" | "settled" | "open" | "send" }) {
  if (kind === "current") return <CircleDot aria-hidden className="size-4 shrink-0 text-primary" />;
  if (kind === "done") return <Check aria-hidden className="size-4 shrink-0 text-emerald-400" />;
  if (kind === "settled") return <Check aria-hidden className="size-4 shrink-0 text-muted-foreground" />;
  if (kind === "send") return <Send aria-hidden className="size-4 shrink-0 text-muted-foreground" />;
  return <Circle aria-hidden className="size-4 shrink-0 text-muted-foreground" />;
}

// The spec site floats its comments button over the page's corner. The tray carries it instead and opens the same panel.
function CommentsButton() {
  const [toggle, setToggle] = React.useState<HTMLElement | null>(null);
  const [count, setCount] = React.useState("");
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    let target: HTMLElement | null = null;
    const read = () => {
      setCount(target?.querySelector(".annot-count")?.textContent?.trim() ?? "");
      setOpen(target?.getAttribute("aria-expanded") === "true");
    };
    const own = new MutationObserver(read);
    const find = () => {
      const found = document.querySelector<HTMLElement>(".annot-toggle");
      if (!found || found === target) return;
      target = found;
      setToggle(found);
      own.disconnect();
      own.observe(found, { subtree: true, childList: true, characterData: true, attributes: true });
      read();
    };
    const page = new MutationObserver(find);
    page.observe(document.body, { childList: true, subtree: true });
    find();
    return () => { page.disconnect(); own.disconnect(); };
  }, []);
  if (!toggle) return null;
  const n = Number(count) || 0;
  return (
    <Button variant="ghost" aria-expanded={open} onClick={() => toggle.click()}>
      <MessageSquare />Comments
      {n ? <span className="rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground">{n}<span className="sr-only"> open</span></span> : null}
    </Button>
  );
}

// The spec site renders the share control at the end of the page; it moves into the header so it sits with the other page tools.
function ShareHost() {
  const ref = React.useRef<HTMLSpanElement>(null);
  React.useEffect(() => {
    const slot = document.querySelector(".share-slot");
    if (slot && ref.current && slot.parentElement !== ref.current) ref.current.appendChild(slot);
  }, []);
  return <span ref={ref} className="contents" />;
}
function SummaryList({ rows, onEdit }: { rows: { stage: Stage; text: string; source: string; open?: boolean }[]; onEdit?: (stage: Stage) => void }) {
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {rows.map((row) => (
        <li key={row.stage} className="grid gap-2 px-4 py-3 sm:grid-cols-[10rem_1fr_auto] sm:items-start">
          <span className="font-medium">{LABEL[row.stage] ?? row.stage}</span>
          <span className="min-w-0">
            <span className={cn("block break-words", row.open && "text-amber-300")}>{row.text}</span>
            {row.source ? <span className="block text-sm text-muted-foreground">{row.source}</span> : null}
          </span>
          {onEdit ? <Button variant="outline" size="sm" onClick={() => onEdit(row.stage)}><Pencil />Edit</Button> : null}
        </li>
      ))}
    </ul>
  );
}

type StageProps = {
  stage: Stage;
  session: Session;
  value: StageState;
  onChange: (v: StageState) => void;
  names: (id: string) => string;
  known: Record<string, Item>;
  remember: (items: Item[]) => void;
  blockedBy: (item: Item, stage: Stage, field?: string) => string | null;
  state: WizardState;
  footer: React.ReactNode;
};

function StageView(props: StageProps) {
  const { stage, session, value, onChange, footer } = props;
  const launch = session.stages[stage];
  const unavailable = (value.unavailable ?? []).length > 0;
  if (value.settled) {
    return (
      <section className="space-y-5">
        <h2 className="text-2xl font-semibold">{QUESTION[stage]}</h2>
        <div className="rounded-lg border bg-card px-4 py-4">
          <p><span className="text-muted-foreground">{SOURCE_WORDS[value.source ?? "request"] ?? value.source}: </span>{value.value}</p>
          <Button className="mt-3" variant="outline" size="sm" onClick={() => onChange(emptyStage(stage))}><Pencil />Edit</Button>
        </div>
        {footer}
      </section>
    );
  }
  return (
    <section className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold">{QUESTION[stage]}</h2>
        {launch.status === "open" && PICKS[stage] && (stage !== "evidence" || outlineOf(session, props.state)?.sections.some((section) => section.evidence.length > 1)) ? (
          <p className="text-muted-foreground">{PICKS[stage]}</p>
        ) : null}
        {unavailable && !FIELD_STAGES.includes(stage) ? <UnavailableNote /> : null}
      </div>
      {launch.status === "settled" && launch.value ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-3" data-earlier>
          <p className="min-w-0 flex-1"><span className="text-muted-foreground">Earlier ({(SOURCE_WORDS[launch.source ?? "request"] ?? launch.source ?? "").toLowerCase()}): </span>{launch.value}</p>
        </div>
      ) : null}
      {stage === "outline" ? <OutlineStage {...props} />
        : stage === "evidence" ? <EvidenceStage {...props} />
        : FIELD_STAGES.includes(stage) ? <FieldStage {...props} />
        : <ChoiceStage {...props} />}
      <CustomDirection stage={stage} value={value} onChange={onChange} />
      {footer}
    </section>
  );
}

function UnavailableNote() {
  return <p className="text-sm text-muted-foreground">Your saved preference couldn't be read. Choose one here.</p>;
}

function CustomDirection({ stage, value, onChange }: { stage: Stage; value: StageState; onChange: (v: StageState) => void }) {
  const [writing, setWriting] = React.useState(Boolean(value.custom));
  return (
    <div className="space-y-3">
      {writing ? (
        <div className="space-y-2">
          <label className="block font-medium" htmlFor={`custom-${stage}`}>Your own direction for {LABEL[stage].toLowerCase()}</label>
          <Textarea
            id={`custom-${stage}`}
            value={value.custom ?? ""}
            maxLength={2000}
            placeholder="Describe it in your own words. This overrides the list."
            onChange={(e) => onChange({ ...value, custom: e.target.value, source: e.target.value ? "user" : value.source })}
          />
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {!writing ? <Button variant="secondary" onClick={() => setWriting(true)}><Pencil />Write my own</Button> : (
          <Button variant="ghost" onClick={() => { setWriting(false); const { custom: _c, ...rest } = value; onChange(rest); }}><X />Remove my words</Button>
        )}
      </div>
    </div>
  );
}

const SelectContext = React.createContext<{ picked: boolean; onToggle?: () => void }>({ picked: false });

// Hovering a card highlights it and clicking anywhere on it chooses it. Its title is the real toggle button, so
// keyboard and screen reader users reach it there, and controls inside the card, such as a player, keep their clicks.
function SelectCard({ picked, onToggle, onHover, className, children, as: Tag = "li" }: {
  picked: boolean; onToggle?: () => void; onHover?: () => void; className?: string; children: React.ReactNode; as?: "li" | "div";
}) {
  const click = (e: React.MouseEvent) => {
    if (!onToggle || (e.target as HTMLElement).closest("a,button,audio,video[controls],input,textarea,select")) return;
    if (window.getSelection()?.toString()) return;
    onToggle();
  };
  return (
    <SelectContext.Provider value={{ picked, onToggle }}>
      <Tag onClick={click} onMouseEnter={onHover} onFocus={onHover} className={cn("relative overflow-hidden rounded-lg border bg-card transition-[border-color,background-color,box-shadow]",
        onToggle && "cursor-pointer hover:border-foreground/50 hover:bg-accent/40 has-[[data-select]:focus-visible]:ring-2 has-[[data-select]:focus-visible]:ring-ring",
        picked && "border-primary ring-2 ring-primary hover:border-primary", className)}>
        {picked ? (
          <span aria-hidden className="pointer-events-none absolute right-2 top-2 z-10 flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md">
            <Check className="size-4" />
          </span>
        ) : null}
        {children}
      </Tag>
    </SelectContext.Provider>
  );
}

function SelectTitle({ className, children }: { className?: string; children: React.ReactNode }) {
  const { picked, onToggle } = React.useContext(SelectContext);
  if (!onToggle) return <span className={className}>{children}</span>;
  return (
    <button type="button" data-select aria-pressed={picked} onClick={onToggle} className={cn("text-left focus-visible:outline-none", className)}>
      {children}
    </button>
  );
}

// A row of full cards that scrolls sideways: hold and drag with a mouse, swipe on touch, or use the arrow buttons.
// The next card peeks in at the edge. A drag never counts as a click, so dragging across a card does not choose it.
function Carousel({ label, children }: { label: string; children: React.ReactNode[] }) {
  const ref = React.useRef<HTMLUListElement>(null);
  const dragged = React.useRef(false);
  const [dragging, setDragging] = React.useState(false);
  const [edges, setEdges] = React.useState({ start: true, end: true, index: 0 });
  const measure = React.useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const items = Array.from(el.children) as HTMLElement[];
    const index = items.reduce((best, item, i) => Math.abs(item.offsetLeft - el.offsetLeft - el.scrollLeft) < Math.abs(items[best].offsetLeft - el.offsetLeft - el.scrollLeft) ? i : best, 0);
    setEdges({ start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2, index });
  }, []);
  React.useEffect(() => {
    measure();
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [measure, children.length]);
  const go = (step: number) => {
    const el = ref.current;
    const target = el?.children[Math.max(0, Math.min(children.length - 1, edges.index + step))] as HTMLElement | undefined;
    if (el && target) el.scrollTo({ left: target.offsetLeft - el.offsetLeft, behavior: "smooth" });
  };
  const down = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || (e.target as HTMLElement).closest("a,button,audio,video,input,textarea,select")) return;
    const el = ref.current!;
    const x = e.clientX, left = el.scrollLeft;
    dragged.current = false;
    const move = (m: PointerEvent) => {
      if (!dragged.current && Math.abs(m.clientX - x) < 6) return;
      if (!dragged.current) { dragged.current = true; setDragging(true); el.style.scrollSnapType = "none"; el.style.scrollBehavior = "auto"; window.getSelection()?.removeAllRanges(); }
      el.scrollLeft = left - (m.clientX - x);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!dragged.current) return;
      setDragging(false);
      el.style.scrollBehavior = "";
      const items = Array.from(el.children) as HTMLElement[];
      const nearest = items.reduce((best, item) => Math.abs(item.offsetLeft - el.offsetLeft - el.scrollLeft) < Math.abs(best.offsetLeft - el.offsetLeft - el.scrollLeft) ? item : best, items[0]);
      if (nearest) el.scrollTo({ left: nearest.offsetLeft - el.offsetLeft, behavior: "smooth" });
      window.setTimeout(() => { el.style.scrollSnapType = ""; }, 400);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const click = (e: React.MouseEvent) => {
    if (!dragged.current) return;
    dragged.current = false;
    e.stopPropagation();
    e.preventDefault();
  };
  return (
    <div className="space-y-2">
      <ul ref={ref} aria-label={label} onScroll={measure} onPointerDown={down} onClickCapture={click}
        className={cn("-mx-1 flex gap-4 overflow-x-auto overscroll-x-contain px-1 py-1 [scrollbar-width:thin]",
          dragging ? "cursor-grabbing select-none" : "cursor-grab snap-x snap-mandatory scroll-smooth",
          "[&>*]:w-[min(46rem,88%)] [&>*]:shrink-0 [&>*]:snap-start")}>
        {children}
      </ul>
      {children.length > 1 ? (
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Previous" tip="Previous" reason={edges.start ? "This is the first one" : null} onClick={() => go(-1)}><ChevronLeft /></Button>
          <Button variant="outline" size="icon" aria-label="Next" tip="Next" reason={edges.end ? "This is the last one" : null} onClick={() => go(1)}><ChevronRight /></Button>
          <span className="text-sm tabular-nums text-muted-foreground">{edges.index + 1} of {children.length}</span>
        </div>
      ) : null}
    </div>
  );
}

// With no onToggle the option is the only one offered: it shows as settled, with `settled` saying what it does.
function OptionCard({ item, stage, assets, picked, recommended, reason, onToggle, settled }: {
  item: Item; stage: Stage; assets: string; picked: boolean; recommended?: boolean; reason?: string; onToggle?: () => void; settled?: string;
}) {
  return (
    <SelectCard picked={picked} onToggle={onToggle}>
      <ExampleView item={item} stage={stage} assets={assets} />
      <div className="space-y-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <SelectTitle className="font-semibold">{item.name}</SelectTitle>
          {KIND_WORDS[item.kind] ? <Badge tip={kindTip(item)}>{KIND_WORDS[item.kind]}</Badge> : null}
          {recommended ? <Badge tone="emerald" tip="The agent's recommendation for this film">Recommended</Badge> : null}
        </div>
        {reason ? <p className="text-sm">{reason}</p> : null}
        {item.description ? <p className="text-sm text-muted-foreground">{item.description}</p> : null}
        {!onToggle && settled ? <p className="text-sm font-medium">{settled}</p> : null}
      </div>
    </SelectCard>
  );
}

function ChoiceStage({ stage, session, value, onChange, known, remember, blockedBy }: StageProps) {
  const [browsing, setBrowsing] = React.useState(false);
  const options = session.stages[stage].options;
  const choices = value.choices ?? [];
  const extra = choices.filter((id) => !options.some((o) => o.id === id)).map((id) => known[id]).filter(Boolean) as Item[];
  const toggle = (id: string) => {
    const next = choices.includes(id) ? choices.filter((c) => c !== id) : [...choices, id];
    onChange({ ...value, choices: next, source: next.length || value.custom ? "user" : undefined });
  };
  // Options that clash with an earlier pick are left out, not greyed out.
  const fits = (item: Item, picked: boolean) => picked || !blockedBy(item, stage);
  const shown = options.filter((o) => o.item && fits(o.item, choices.includes(o.id)));
  const all: Option[] = [...shown, ...extra.map((item) => ({ id: item.id, item }))];
  const [focusId, setFocusId] = React.useState<string | null>(null);
  const focused = all.find((o) => o.id === focusId) ?? all.find((o) => choices.includes(o.id)) ?? all.find((o) => o.recommended) ?? all[0];
  return (
    <>
      {focused ? (
        <div className="space-y-3">
          <SelectCard as="div" picked={choices.includes(focused.id)} onToggle={() => toggle(focused.id)} className="grid lg:grid-cols-[3fr_2fr]">
            <ExampleView key={focused.id} item={focused.item as Item} stage={stage} assets={session.assets} />
            <div className="space-y-3 p-4 pr-12">
              <div className="flex flex-wrap items-center gap-2">
                <SelectTitle className="text-lg font-semibold">{focused.item!.name}</SelectTitle>
                {KIND_WORDS[focused.item!.kind] ? <Badge tip={kindTip(focused.item!)}>{KIND_WORDS[focused.item!.kind]}</Badge> : null}
                {focused.recommended ? <Badge tone="emerald" tip="The agent's recommendation for this film">Recommended</Badge> : null}
              </div>
              {focused.reason ? <p>{focused.reason}</p> : null}
              {focused.item!.description ? <p className="text-sm text-muted-foreground">{focused.item!.description}</p> : null}
            </div>
          </SelectCard>
          {all.length > 1 ? (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3" aria-label="All options">
              {all.map((o) => (
                <SelectCard key={o.id} picked={choices.includes(o.id)} onHover={() => setFocusId(o.id)} onToggle={() => { setFocusId(o.id); toggle(o.id); }}
                  className={cn("rounded-md", o.id === focused.id && !choices.includes(o.id) && "border-foreground/60")}>
                  <span className="pointer-events-none relative block aspect-video overflow-hidden">
                    <span className="absolute left-0 top-0 block w-[200%] origin-top-left scale-50"><ExampleView item={o.item as Item} stage={stage} assets={session.assets} /></span>
                  </span>
                  <SelectTitle className="block w-full px-2 py-1.5 text-sm leading-snug">{o.item!.name}</SelectTitle>
                </SelectCard>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      {!shown.length && !extra.length ? <Empty>No options were picked for this stage. Search the library or write your own.</Empty> : null}
      <Button variant="outline" onClick={() => setBrowsing(true)}><Search />Search the whole {LIBRARY_NOUN[stage]} library</Button>
      <LibrarySheet open={browsing} onOpenChange={setBrowsing} stage={stage} session={session} choices={choices} onToggle={toggle} remember={remember} fits={(item) => fits(item, choices.includes(item.id))} />
    </>
  );
}

function OutlineStage({ stage, session, value, onChange, state, known, remember, blockedBy }: StageProps) {
  const [browsing, setBrowsing] = React.useState(false);
  const launch = session.stages.outline;
  const outlines = launch.outlines ?? [];
  const chosen = outlineOf(session, state);
  const choices = value.choices ?? [];
  const opens = (item?: Item | null) => Boolean(item && chosen && item.shapes?.includes(chosen.shape));
  const choose = (id: string) => {
    if (value.outline === id) return;
    const next = outlines.find((o) => o.id === id);
    onChange({ ...value, outline: id, choices: choices.filter((c) => next && known[c]?.shapes?.includes(next.shape)), source: "user" });
  };
  // A film has one opening, so choosing one replaces the last.
  const toggle = (id: string) => onChange({ ...value, choices: choices.includes(id) ? [] : [id], source: "user" });
  const fits = (item: Item) => opens(item) && (choices.includes(item.id) || !blockedBy(item, stage));
  const openers = launch.options.filter((o) => o.item && fits(o.item));
  const extra = choices.filter((id) => !launch.options.some((o) => o.id === id)).map((id) => known[id]).filter(Boolean) as Item[];
  const only = openers.length === 1 && !choices.length ? openers[0] : null;
  const pace = paceFor(chosenVoice(session, state), session.context.paces);
  const pickedLength = state.stages.delivery?.fields?.duration?.length;
  return (
    <>
      {outlines.length ? (
        <Carousel label="Outlines">
          {outlines.map((o) => {
            const on = chosen?.id === o.id;
            const length = o.lengths.find((l) => l.id === pickedLength) ?? o.lengths.find((l) => l.recommended) ?? o.lengths[0];
            return (
              <SelectCard key={o.id} picked={on} onToggle={() => choose(o.id)} className="space-y-3 px-4 py-4">
                <div className="min-w-0 space-y-1 pr-10">
                  <div className="flex flex-wrap items-center gap-2">
                    <SelectTitle className="text-lg font-semibold">{o.title}</SelectTitle>
                    {o.recommended ? <Badge tone="emerald" tip="The agent's recommendation for this film">Recommended</Badge> : null}
                  </div>
                  {o.reason ? <p className="text-sm">{o.reason}</p> : null}
                </div>
                <ol className="divide-y rounded-md border bg-background/60" aria-label={`${o.title}, its parts in order`}>
                  {o.sections.map((section, i) => (
                    <li key={section.id} className="grid gap-x-4 gap-y-1 px-3 py-3 md:grid-cols-[minmax(10rem,14rem)_1fr]">
                      <span className="flex items-start gap-2">
                        <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums text-slate-950", partColor({ section: section.id }, i, o.sections.map(s => s.id)))}>{i + 1}</span>
                        <span className="pt-0.5 font-medium leading-snug">{section.heading}</span>
                      </span>
                      <span className="space-y-1 text-sm">
                        <span className="block">{section.says}</span>
                        {section.link ? <span className="block text-muted-foreground">Leads on: {section.link}</span> : null}
                      </span>
                    </li>
                  ))}
                </ol>
                {length ? (() => {
                  const timed = lengthOf(length, pace);
                  return (
                    <div className="space-y-1.5">
                      <LengthBar length={timed} order={o.sections.map((s) => s.id)} />
                      <p className="text-sm text-muted-foreground">
                        <span className="font-medium text-foreground">{spokenLength(timed.total)}</span>. {length.covers}
                        {o.lengths.length > 1 ? `. Delivery offers ${o.lengths.length} lengths.` : ""}
                      </p>
                    </div>
                  );
                })() : null}
              </SelectCard>
            );
          })}
        </Carousel>
      ) : <Empty>No outline was drafted for this film. Write your own below.</Empty>}
      {chosen ? (
        <div className="space-y-3">
          <h3 className="text-lg font-semibold">{only ? "How it opens" : "How should it open?"}</h3>
          <p className="text-sm text-muted-foreground">
            {only ? `This is the opening offered for a ${chosen.shape} explanation.` : `Choose one opening. These suit a ${chosen.shape} explanation.`}
          </p>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {openers.map((o) => (
              <OptionCard key={o.id} item={o.item as Item} stage={stage} assets={session.assets} picked={Boolean(only) || choices.includes(o.id)} recommended={o.recommended} reason={o.reason}
                onToggle={only ? undefined : () => toggle(o.id)} settled="The film opens this way" />
            ))}
            {extra.map((item) => (
              <OptionCard key={item.id} item={item} stage={stage} assets={session.assets} picked onToggle={() => toggle(item.id)} />
            ))}
          </ul>
          {!openers.length && !extra.length ? <Empty>No opening was picked for this outline. Search the library or write your own.</Empty> : null}
          <Button variant="outline" onClick={() => setBrowsing(true)}><Search />Search the whole {LIBRARY_NOUN[stage]} library</Button>
          <LibrarySheet open={browsing} onOpenChange={setBrowsing} stage={stage} session={session} choices={choices} onToggle={toggle} remember={remember} fits={fits} />
        </div>
      ) : outlines.length ? <p className="text-sm text-muted-foreground">Choose an outline to see the openings that fit it.</p> : null}
    </>
  );
}

function EvidenceStage({ stage, session, value, onChange, state, blockedBy }: StageProps) {
  const outline = outlineOf(session, state);
  const byId = new Map(session.stages.evidence.options.map((o) => [o.id, o]));
  if (!outline) return <Empty>Evidence is chosen for each part of the outline. Choose an outline first, or write your own.</Empty>;
  const toggle = (sectionId: string, id: string) => {
    const current = value.sections?.[sectionId] ?? [];
    const nextIds = current.includes(id) ? current.filter((c) => c !== id) : [...current, id];
    const sections = { ...(value.sections ?? {}) };
    if (nextIds.length) sections[sectionId] = nextIds; else delete sections[sectionId];
    const any = Object.keys(sections).length > 0;
    onChange({ ...value, for: outline.id, sections, source: any || value.custom ? "user" : undefined });
  };
  const partsOf = (section: Section) => {
    const picked = value.sections?.[section.id] ?? [];
    const options = section.evidence.map((id) => byId.get(id)).filter((o): o is Option => Boolean(o?.item))
      .filter((o) => picked.includes(o.id) || !blockedBy(o.item as Item, stage));
    // A part offered one piece of evidence shows it without asking.
    const single = section.evidence.length === 1;
    return { picked, options, single };
  };
  return (
    <>
    <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5" aria-label="The film, part by part">
      {outline.sections.map((section, i) => {
        const { picked, options, single } = partsOf(section);
        const shows = single ? options[0] : options.find((o) => picked.includes(o.id));
        return (
          <li key={section.id}>
            <a href={`#part-${section.id}`} className="tap block overflow-hidden rounded-md border bg-card transition-colors hover:border-foreground/40">
              {shows ? <span className="pointer-events-none block"><ExampleView item={shows.item as Item} stage={stage} assets={session.assets} /></span> : (
                <span className="flex aspect-video w-full items-center justify-center bg-muted/40 px-3 text-center text-sm text-muted-foreground">
                  {options.length ? "Not chosen yet" : "Narration"}
                </span>
              )}
              <span className="flex items-start gap-2 px-2 py-1.5 text-sm leading-snug">
                <span className="tabular-nums text-muted-foreground">{i + 1}</span>
                <span className="font-medium">{section.heading}</span>
              </span>
            </a>
          </li>
        );
      })}
    </ol>
    <ol className="space-y-6">
      {outline.sections.map((section, i) => {
        const { picked, options, single } = partsOf(section);
        return (
          <li key={section.id} id={`part-${section.id}`} className="scroll-mt-24 space-y-3">
            <div>
              <h3 className="text-lg font-semibold"><span className="mr-2 tabular-nums text-muted-foreground">{i + 1}</span>{section.heading}</h3>
              <p className="text-sm text-muted-foreground">{section.says}</p>
            </div>
            {options.length ? (
              <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {options.map((o) => (
                  <OptionCard key={o.id} item={o.item as Item} stage={stage} assets={session.assets} picked={single || picked.includes(o.id)} recommended={o.recommended} reason={o.reason}
                    onToggle={single ? undefined : () => toggle(section.id, o.id)} settled="This part shows it" />
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">The narration carries this part.</p>}
          </li>
        );
      })}
    </ol>
    </>
  );
}

const PART_COLORS = ["bg-sky-400", "bg-violet-400", "bg-emerald-400", "bg-amber-400", "bg-rose-400", "bg-teal-400", "bg-fuchsia-400", "bg-lime-400"];

// A part takes its section's color, so the same part keeps one color on every card.
function partColor(part: { section?: string }, i: number, order?: string[]) {
  const at = part.section && order ? order.indexOf(part.section) : -1;
  return PART_COLORS[(at >= 0 ? at : i) % PART_COLORS.length];
}

// One segment per part, sized by its seconds, so the film's pacing reads at a glance. Each segment names its part on hover.
function LengthBar({ length, order }: { length: ReturnType<typeof lengthOf>; order?: string[] }) {
  const timed = length.parts.filter((p) => p.seconds);
  if (!timed.length) return null;
  return (
    <div className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full" role="img"
      aria-label={`${spokenLength(length.total)}: ${timed.map((p) => `${p.label}, ${spokenLength(p.seconds!)}`).join("; ")}`}>
      {timed.map((part, i) => (
        <span key={`${part.label}-${i}`} title={`${part.label}, ${spokenLength(part.seconds!)}`} style={{ flexGrow: part.seconds! }}
          className={cn("min-w-1 basis-0", partColor(part, i, order))} />
      ))}
    </div>
  );
}

function LengthLegend({ length, order }: { length: ReturnType<typeof lengthOf>; order?: string[] }) {
  return (
    <ul className="space-y-1 text-sm">
      {length.parts.map((part, i) => (
        <li key={`${part.label}-${i}`} className="flex items-start gap-2">
          <span aria-hidden className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", partColor(part, i, order))} />
          <span className="min-w-0 flex-1">{part.label}</span>
          <span className="shrink-0 tabular-nums text-muted-foreground">{part.seconds ? `${part.seconds} s` : ""}</span>
        </li>
      ))}
    </ul>
  );
}

// Items that clash with an earlier pick are hidden, so they leave the count too.
function libraryCount(results: { total: number; items: Item[] }, fits: (item: Item) => boolean) {
  const count = results.total - (results.items.length - results.items.filter(fits).length);
  return `${count} item${count === 1 ? "" : "s"}`;
}

function LibrarySheet({ open, onOpenChange, stage, session, choices, onToggle, remember, fits }: {
  open: boolean; onOpenChange: (v: boolean) => void; stage: Stage; session: Session; choices: string[];
  onToggle: (id: string) => void; remember: (items: Item[]) => void; fits: (item: Item) => boolean;
}) {
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<{ total: number; items: Item[] } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const searchTicket = React.useRef(0);
  // Only the newest search may update the results, so a slow earlier query never overwrites a later one.
  const run = React.useCallback((q: string, offset: number) => {
    const ticket = ++searchTicket.current;
    setLoading(true);
    api<{ total: number; items: Item[] }>(`/_creative/api/search?stage=${stage}&q=${encodeURIComponent(q)}&limit=24&offset=${offset}`)
      .then((r) => {
        if (ticket !== searchTicket.current) return;
        remember(r.items);
        setResults((prev) => (offset && prev ? { total: r.total, items: [...prev.items, ...r.items] } : r));
        setError(null);
      })
      .catch((e: Error) => { if (ticket === searchTicket.current) setError(e.message); })
      .finally(() => { if (ticket === searchTicket.current) setLoading(false); });
  }, [stage, remember]);
  React.useEffect(() => {
    if (!open) return;
    setLoading(true);
    const t = window.setTimeout(() => run(query, 0), 200);
    return () => window.clearTimeout(t);
  }, [open, query, run]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title={`The whole ${LIBRARY_NOUN[stage]} library`} description={`Search names, descriptions and tags. ${stage === "outline" ? "Choose one opening." : PICKS[stage] ?? ""}`.trim()} className="sm:max-w-3xl">
        <div className="space-y-4">
          <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search, for example: kinetic type" aria-label="Search the library" maxLength={200} />
          {error ? <p role="alert" className="text-red-300">{error}</p> : null}
          <p className="text-sm text-muted-foreground" aria-live="polite">{loading ? "Searching" : results ? libraryCount(results, fits) : ""}</p>
          <ul className="grid gap-4 sm:grid-cols-2">
            {(results?.items ?? []).filter(fits).map((item) => (
              <SelectCard key={item.id} picked={choices.includes(item.id)} onToggle={() => onToggle(item.id)} className="bg-background">
                <ExampleView item={item} stage={stage} assets={session.assets} />
                <div className="space-y-2 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <SelectTitle className="font-semibold">{item.name}</SelectTitle>
                    {KIND_WORDS[item.kind] ? <Badge tip={kindTip(item)}>{KIND_WORDS[item.kind]}</Badge> : null}
                    {item.category ? <Badge tip={`The library's own group for this ${(KIND_WORDS[item.kind] ?? "entry").toLowerCase()}.`}>{item.category}</Badge> : null}
                  </div>
                  {item.description ? <p className="text-sm text-muted-foreground">{item.description}</p> : null}
                </div>
              </SelectCard>
            ))}
          </ul>
          {results && !loading && !results.items.length ? <Empty>Nothing matches. Try fewer words.</Empty> : null}
          {results && results.items.length < results.total ? (
            <Button variant="outline" onClick={() => run(query, results.items.length)} reason={loading ? "Loading" : null}>Show more</Button>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function FieldStage({ stage, session, value, onChange, blockedBy, state }: StageProps) {
  const fields = session.fields[stage as "audio" | "delivery"] ?? [];
  const prefs = session.context.preferences ?? [];
  const setField = (name: string, entry: FieldValue | null) => {
    const next = { ...(value.fields ?? {}) };
    if (entry) next[name] = entry; else delete next[name];
    onChange({ ...value, fields: next });
  };
  return (
    <div className="space-y-5">
      {stage === "delivery" && session.context.audience ? (
        <p className="text-muted-foreground">Audience: <span className="text-foreground">{session.context.audience}</span></p>
      ) : null}
      {fields.map((field) => {
        const current = value.fields?.[field.name];
        const pref = prefs.find((p) => p.stage === stage && p.field === field.name);
        const isUnavailable = (value.unavailable ?? []).includes(field.name);
        const launched = field.name === "music" ? session.context.tracks ?? [] : [];
        const launchedPick = current?.id === SUPPLIED_TRACK && launched.some((t) => t.path === current.value);
        const pickedItem = launchedPick ? undefined : field.options.find((i) => i.id === current?.id);
        if (stage === "delivery" && field.name === "duration") {
          return (
            <LengthField key={field.name} label={field.label} current={current} options={outlineOf(session, state)?.lengths ?? []}
              sections={outlineOf(session, state)?.sections} noOutline={!outlineOf(session, state)}
              pace={paceFor(chosenVoice(session, state), session.context.paces)} onChange={(v) => setField(field.name, v)} />
          );
        }
        return (
          <fieldset key={field.name} className="space-y-2 rounded-lg border bg-card px-4 py-3">
            <legend className="sr-only">{field.label}</legend>
            <p className="font-semibold">{field.label}</p>
            {isUnavailable ? <UnavailableNote /> : null}
            {current && !current.id && current.value ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="rounded-md border border-primary px-2.5 py-1 font-medium">{current.value}</span>
                <span className="text-sm text-muted-foreground">
                  {current.source === "remembered" ? `Remembered from ${pref?.from ?? "your project preferences"}` : SOURCE_WORDS[current.source] ?? current.source}
                </span>
                <Button size="sm" variant="outline" onClick={() => setField(field.name, null)}><Pencil />Change</Button>
              </div>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="group" aria-label={field.label}>
                {launched.map((track) => (
                  <SuppliedTrack key={track.path} track={track} picked={launchedPick && current?.value === track.path}
                    onToggle={() => setField(field.name, launchedPick && current?.value === track.path ? null
                      : { source: "user", id: SUPPLIED_TRACK, value: track.path, measured: track })} />
                ))}
                {field.options.filter((item) => pickedItem?.id === item.id || !blockedBy(item, stage, field.name)).map((item) => (
                  <OptionCard key={item.id} item={item} stage={stage} assets={session.assets} picked={pickedItem?.id === item.id}
                    reason={session.stages[stage].fieldReasons?.[item.id]}
                    onToggle={() => setField(field.name, pickedItem?.id === item.id ? null : { source: "user", id: item.id })} />
                ))}
              </ul>
            )}
            {current && pickedItem?.needsText ? (
              <Input
                aria-label={`${field.label} details`}
                value={current.value ?? ""}
                maxLength={2000}
                placeholder={field.name === "voice" ? "Which voice, by name" : "Describe it"}
                onChange={(e) => setField(field.name, { ...current, value: e.target.value })}
              />
            ) : null}
            {current && pickedItem?.needsTrack ? (
              <TrackInput value={current} optional={Boolean(pickedItem.trackOptional)} onChange={(v) => setField(field.name, v)} />
            ) : null}
          </fieldset>
        );
      })}
    </div>
  );
}

// Lengths come from what the film must cover. Each card shows its parts and a total that is their sum; none is preselected.
function LengthField({ label, current, options, sections, noOutline, pace, onChange }: {
  label: string; current?: FieldValue; options: LengthOption[]; sections?: Section[]; noOutline?: boolean; pace: Pace | null; onChange: (v: FieldValue | null) => void;
}) {
  const [writing, setWriting] = React.useState(Boolean(current && !current.length && current.value));
  // One length on offer is the film's length, unless the user writes their own.
  const single = options.length === 1 && !(current && !current.length);
  const order = sections?.map((s) => s.id);
  const timedAt = options.map((o) => lengthOf(o, pace).timedAt).find(Boolean);
  return (
    <fieldset className="space-y-3 rounded-lg border bg-card px-4 py-3">
      <legend className="sr-only">{label}</legend>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{label}</span>
        <span className="text-sm text-muted-foreground">{current ? SOURCE_WORDS[current.source] ?? current.source : single ? SOURCE_WORDS.only : "Not chosen yet"}</span>
      </div>
      {noOutline && !options.length ? <p className="text-sm text-muted-foreground">Each length is built from the outline's parts. Choose an outline first, or write your own length.</p> : null}
      <ul className="grid gap-3 md:grid-cols-2" role="group" aria-label={label}>
        {options.map((option) => {
          const on = single || current?.length === option.id;
          const length = lengthOf(option, pace);
          return (
            <SelectCard key={option.id} picked={on} className="space-y-3 px-4 py-4"
              onToggle={single ? undefined : () => { setWriting(false); onChange(on ? null : { source: "user", length: option.id }); }}>
              <div className="space-y-0.5 pr-10">
                <div className="flex flex-wrap items-center gap-2">
                  <SelectTitle className="text-2xl font-semibold tabular-nums">{spokenLength(length.total)}</SelectTitle>
                  {option.recommended ? <Badge tone="emerald" tip="The agent's recommendation for this film">Recommended</Badge> : null}
                </div>
                <p className="text-sm text-muted-foreground">{option.covers}</p>
              </div>
              <LengthBar length={length} order={order} />
              <LengthLegend length={length} order={order} />
              {option.reason ? <p className="text-sm">{option.reason}</p> : null}
            </SelectCard>
          );
        })}
      </ul>
      {timedAt ? <p className="text-xs text-muted-foreground">{timedAt}.</p> : null}
      {writing ? (
        <Input aria-label="Your own length" placeholder="Your own length, and what it should cover" maxLength={2000} value={current?.length ? "" : current?.value ?? ""}
          onChange={(e) => onChange(e.target.value ? { source: "user", value: e.target.value } : null)} />
      ) : (
        <Button size="sm" variant="ghost" onClick={() => { setWriting(true); if (current?.length) onChange(null); }}><Pencil />Write my own length</Button>
      )}
    </fieldset>
  );
}

const LUFS_TIP = "Loudness in LUFS: how loud the track feels on average. Streaming platforms play around -14 LUFS; a quieter number means a quieter track.";
const DBTP_TIP = "True peak in dBTP: the loudest instant in the track. At or above -1 dBTP it can distort once the video is encoded.";

function TrackFacts({ m }: { m: Measured }) {
  const known = (n?: number | null) => n !== undefined && n !== null;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
      <span>Length {formatSeconds(m.seconds)}</span>
      <Badge tip={LUFS_TIP}>Loudness {known(m.lufs) ? `${m.lufs!.toFixed(1)} LUFS` : "unknown"}</Badge>
      <Badge tip={DBTP_TIP}>True peak {known(m.truePeak) ? `${m.truePeak!.toFixed(1)} dBTP` : "unknown"}</Badge>
    </p>
  );
}

function SuppliedTrack({ track, picked, onToggle }: { track: Measured; picked: boolean; onToggle: () => void }) {
  const path = track.path ?? "";
  return (
    <SelectCard picked={picked} onToggle={onToggle} className="space-y-2 p-3">
      <SelectTitle className="break-all pr-10 font-semibold">{fileName(path)}</SelectTitle>
      <audio controls preload="metadata" src={trackSrc(path)} aria-label={`Play ${fileName(path)}`} className="w-full" />
      <TrackFacts m={track} />
    </SelectCard>
  );
}

const AUDIO_ACCEPT = "audio/*,.wav,.mp3,.m4a,.aac,.flac,.ogg,.opus";

// A browser never reveals a chosen file's full path, so a picked file is uploaded to the wizard, which keeps it
// beside the launch file and measures it. A typed path is measured where it is.
function TrackInput({ value, optional, onChange }: { value: FieldValue; optional: boolean; onChange: (v: FieldValue) => void }) {
  const [path, setPath] = React.useState(value.measured?.path ? "" : value.value ?? "");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const picker = React.useRef<HTMLInputElement>(null);
  const finish = (request: Promise<Measured>) => {
    setError(null);
    request
      .then((m) => onChange({ ...value, value: m.path, measured: m }))
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(null));
  };
  const measure = () => {
    setBusy("Measuring");
    finish(api<Measured>("/_creative/api/measure", { method: "POST", body: { path } }));
  };
  const upload = (file: File) => {
    setBusy(`Adding ${file.name}`);
    finish(fetch(`/_creative/api/upload?name=${encodeURIComponent(file.name)}`, {
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/octet-stream" }, body: file,
    }).then(async (res) => {
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string }).error ?? `Upload failed (${res.status})`);
      return data as Measured;
    }));
  };
  const m = value.measured;
  return (
    <div className="space-y-3 rounded-md border border-dashed px-3 py-3">
      <p className="font-medium">{optional ? "Already generated it? Choose the downloaded track" : "Choose the track"}</p>
      {optional ? (
        <p className="text-sm text-muted-foreground">
          You can leave this empty. The agent gives you the Suno prompt once the cut is timed, and you can hand the
          track back here or in chat.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <input ref={picker} type="file" accept={AUDIO_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden
          onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) upload(file); }} />
        <Button variant="secondary" onClick={() => picker.current?.click()} reason={busy}>
          {busy?.startsWith("Adding") ? <Loader2 className="animate-spin" /> : <Upload />}Choose a file
        </Button>
        <span className="text-sm text-muted-foreground">or enter its full path</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Input className="min-w-0 flex-1" aria-label="Full path to the music file" placeholder="For example C:\Users\you\Downloads\track.mp3" value={path} maxLength={1000}
          onChange={(e) => setPath(e.target.value)} />
        <Button variant="outline" onClick={measure} reason={!path ? "Enter the file's full path first" : busy}>
          {busy === "Measuring" ? <Loader2 className="animate-spin" /> : null}Use this path
        </Button>
      </div>
      {busy ? <p className="text-sm text-muted-foreground" aria-live="polite">{busy}</p> : null}
      {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
      {m?.path ? (
        <div className="space-y-1">
          <p className="break-all text-sm font-medium">{fileName(m.path)}</p>
          <audio controls preload="metadata" src={trackSrc(m.path)} aria-label={`Play ${fileName(m.path)}`} className="w-full" />
          <TrackFacts m={m} />
        </div>
      ) : null}
    </div>
  );
}
