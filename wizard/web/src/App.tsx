import * as React from "react";
import { Check, ChevronRight, CircleAlert, Clapperboard, Layers, Loader2, MessageSquare, Palette, Pause, Pencil, Play, Search, Upload, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Empty, Input, Textarea } from "@/components/ui/misc";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Tip } from "@/components/ui/tooltip";

const STAGES = ["outline", "evidence", "visual", "motion", "audio", "delivery"] as const;
type Stage = (typeof STAGES)[number];
const FIELD_STAGES: Stage[] = ["audio", "delivery"];
const STEPS = [...STAGES, "summary"] as const;
export type Step = (typeof STEPS)[number];
// Each step is its own spec-site page, a sibling of the current one.
const pageOf = (step: Step) => `../${step}/`;

const LABEL: Record<Stage, string> = { outline: "Outline", evidence: "Evidence", visual: "Visual direction", motion: "Motion", audio: "Audio", delivery: "Delivery" };
const QUESTION: Record<Stage, string> = {
  outline: "Which story should we tell?",
  evidence: "What should each part show?",
  visual: "How should the film look?",
  motion: "How should it move?",
  audio: "How should it sound?",
  delivery: "How will viewers watch it?",
};
const FIELD_QUESTION: Record<string, string> = {
  voice: "Who should tell the story?",
  narration: "How should the narration feel?",
  music: "What should play under the voice?",
  duration: "How long should the film run?",
  format: "Which frame fits the screen?",
  viewing: "Will viewers have the sound on?",
};
const LIBRARY_NOUN: Record<Stage, string> = { outline: "opening", evidence: "evidence", visual: "visual", motion: "motion", audio: "audio", delivery: "delivery" };
// What choosing more than one option does on each stage that allows it.
const PICKS: Partial<Record<Stage, string>> = {
  evidence: "What should viewers see? Choose one source or combine several.",
  visual: "Choose a film example or combine several. Keep their colours and type or choose your own.",
  motion: "Pick one movement or combine several across scenes.",
};
const KIND_WORDS: Record<string, string> = {
  template: "Template", skill: "Creative skill", brandkit: "Brand kit", "design-system": "Design system",
  component: "Component", technique: "Technique",
};
const SOURCE_WORDS: Record<string, string> = {
  remembered: "Saved preference", request: "From your request", only: "Only option",
};

const SUPPLIED_TRACK = "cohortex:option/music-supplied";
const ELEVEN_MUSIC = "cohortex:option/music-eleven";
const SUNO = "cohortex:option/music-suno";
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
  field?: string; needsText?: boolean; needsTrack?: boolean; license?: string; use?: string; version?: string; example?: Example | null;
  format?: string; conflicts?: { rule: string; side: number }[]; shapes?: string[];
};
type Option = { id: string; reason?: string; recommended?: boolean; item: Item | null };
type Measured = { path?: string; seconds?: number; lufs?: number; truePeak?: number };
type FieldValue = { source: string; id?: string; value?: string; direction?: string; measured?: Measured; length?: string };
type LengthPart = { label: string; seconds: number | null; words: number | null; section?: string };
type LengthOption = { id: string; covers: string; reason?: string; recommended?: boolean; parts: LengthPart[] };
type Section = { id: string; heading: string; says: string; link?: string; evidence: string[] };
type Outline = { id: string; title: string; shape: string; reason?: string; recommended?: boolean; sections: Section[]; lengths: LengthOption[] };
type Pace = { voice: string; wordsPerSecond: number; from?: string | null };
type StageState = {
  settled?: boolean; source?: string; value?: string; choices?: string[]; custom?: string; fields?: Record<string, FieldValue>; unavailable?: string[];
  outline?: string; for?: string; sections?: Record<string, string[]>;
};
type VisualRole = "direction" | "styling" | "component";
const VISUAL_LABEL = { direction: "Film examples", styling: "Colours and type", component: "Scene elements" };
const VISUAL_HELP = {
  direction: "Choose the examples that show how you want the film to look.",
  styling: "The agent applies these colours and fonts when making the film. A design system also sets spacing, corners and shadows.",
  component: "Add individual elements, such as a title or a background, to your scenes.",
};
type WizardState = { version: 1; launch: string; step: number; stages: Record<Stage, StageState> };
type Preference = { stage: string; field?: string; value?: string; source: string; from?: string };
type Session = {
  film: string;
  visualRoles: Record<string, VisualRole>;
  musicDirection: string;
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

// Saved choices use source:kind/slug, including before their library details have loaded.
function visualRole(session: Session, id: string) {
  return session.visualRoles[id.split(/[:/]/)[1]];
}

async function api<T>(path: string, init?: { method?: string; body?: unknown; keepalive?: boolean }): Promise<T> {
  const res = await fetch(path, {
    keepalive: init?.keepalive,
    method: init?.method ?? "GET",
    credentials: "same-origin",
    headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error((data as { error?: string }).error ?? `Request failed (${res.status})`), { status: res.status });
  return data as T;
}

const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
const reducedMotion = () => motionPreference.matches;
function watchMotion(change: () => void) {
  motionPreference.addEventListener("change", change);
  return () => motionPreference.removeEventListener("change", change);
}

// Ordinary demos use the eight-second seek protocol. A brand showcase owns its
// timeline and replaces its poster only when the player reports readiness.
function DemoFrame({ src, title, active, poster }: { src: string; title: string; active: boolean; poster?: React.ReactNode }) {
  const box = React.useRef<HTMLDivElement>(null);
  const frame = React.useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = React.useState(0.25);
  const [ready, setReady] = React.useState(false);
  const showcase = Boolean(poster);
  React.useLayoutEffect(() => {
    if (!showcase) return;
    const receive = (event: MessageEvent) => {
      if (event.source === frame.current?.contentWindow && event.data?.type === "openmotion:brand-preview-ready") setReady(true);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [showcase]);
  React.useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setScale(el.clientWidth / 1280);
    const resize = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / 1280));
    resize.observe(el);
    return () => resize.disconnect();
  }, []);
  React.useEffect(() => {
    if (showcase) return;
    const post = (time: number) => frame.current?.contentWindow?.postMessage({ type: "motion-demo:seek", time }, "*");
    if (!active) {
      post(4);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      post(((now - start) / 1000) % 8);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, src, showcase]);
  return (
    <div ref={box} className="relative aspect-video w-full overflow-hidden bg-black">
      {!ready && poster}
      <iframe
        ref={frame}
        src={src}
        onLoad={showcase ? undefined : (e) => e.currentTarget.contentWindow?.postMessage({ type: "motion-demo:seek", time: 4 }, "*")}
        title={`${title} example`}
        sandbox="allow-scripts"
        tabIndex={-1}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 origin-top-left border-0"
        style={{ width: 1280, height: 720, transform: `scale(${scale})`, opacity: showcase && !ready ? 0 : 1 }}
      />
    </div>
  );
}

// Only visible cards mount media. A thumbnail uses the installed poster until hovered or focused.
function ExampleView({ item, assets, active }: { item: Item; assets: string; active?: boolean }) {
  const box = React.useRef<HTMLDivElement>(null);
  const [visible, setVisible] = React.useState(false);
  const { preview } = React.useContext(SelectContext);
  const reduce = React.useSyncExternalStore(watchMotion, reducedMotion);
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const seen = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    seen.observe(el);
    return () => seen.disconnect();
  }, [Boolean(item.example)]);
  if (!item.example) return null;
  return (
    <div ref={box} className="aspect-video min-w-0 w-full self-center">
      {visible ? <MediaView item={item} assets={assets} active={(active ?? preview) && !reduce} /> : null}
    </div>
  );
}

function showcaseUrl(item: Item, assets: string) {
  const params = new URLSearchParams({ id: item.id });
  if (item.id === "cohortex:option/identity-derived" && item.example?.type === "specimen") {
    const t = item.example.tokens;
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    // Resolve even OKLCH and HSL through the browser's own sRGB conversion.
    const colors = { bg: t.bg, fg: t.fg, accent: t.accent ?? t.fg, accentOn: t.accentOn ?? t.bg, surface: t.surface ?? t.bg };
    for (const [key, color] of Object.entries(colors)) {
      if (!CSS.supports("color", color)) return null;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      if (a !== 255) return null;
      params.set(key, "#" + [r, g, b].map((n) => n.toString(16).padStart(2, "0")).join(""));
    }
  }
  return `${assets}showcase/film?${params}`;
}

function MediaView({ item, assets, active }: { item: Item; assets: string; active: boolean }) {
  const ex = item.example;
  if (!ex) return null;
  const media = (file: string) => `${assets}media/${file}`;
  if (ex.type === "clip") {
    if (!active && ex.poster) return <img src={media(ex.poster)} alt="" className="aspect-video w-full object-contain" />;
    return <video key={String(active)} src={media(ex.video)} poster={ex.poster ? media(ex.poster) : undefined}
      muted loop playsInline autoPlay={active} preload="metadata" aria-hidden="true" className="pointer-events-none aspect-video w-full bg-black object-contain" />;
  }
  if (ex.type === "image") return <img src={media(ex.file)} alt="" loading="lazy" className="aspect-video w-full bg-black object-contain" />;
  if (ex.type === "specimen" || ex.type === "palette") {
    const t = ex.type === "specimen" ? ex.tokens ?? {} : ex.style ?? {};
    const bg = t.bg ?? t.background ?? "#f7f7f7";
    const ink = t.fg ?? t.foreground ?? "#202125";
    const accent = t.accent ?? t.primary ?? ink;
    const colors = ex.type === "specimen" ? ex.swatches : ex.palette;
    const poster = ex.cover ? <img src={media(ex.cover)} alt="" loading="lazy" className="aspect-video w-full bg-black object-contain" /> : (
      <div className="specimen" style={{ backgroundColor: bg, backgroundImage: t.gradient, color: ink, fontFamily: t.fontBody ?? t.bodyFont }} aria-hidden>
        <div className="specimen-type">
          <span style={{ fontFamily: t.fontMono }}>00:01:24</span>
          <strong style={{ fontFamily: t.fontDisplay ?? t.headingFont }}>A closer<br />look</strong>
          <div className="flex gap-1">{(colors ?? []).map((color, i) => <span key={i} className="h-full flex-1" style={{ backgroundColor: color }} />)}</div>
        </div>
        <div className="specimen-frames">
          {[ink, t.surface ?? bg, accent].map((color, i) => (
            <span key={i} style={{ backgroundColor: color, borderColor: t.border ?? ink, borderRadius: t.radius, boxShadow: t.shadow }}>
              {i === 2 ? <b style={{ color: t.accentOn ?? t.onPrimary ?? bg, fontFamily: t.fontDisplay ?? t.headingFont }}>Aa</b> : null}
            </span>
          ))}
        </div>
      </div>
    );
    const src = active && showcaseUrl(item, assets);
    return src ? <DemoFrame key={item.id} src={src} title={item.name} active poster={poster} /> : poster;
  }
  if (ex.type === "demo") {
    if (!active && ex.still) return <img src={`${assets}lib/${ex.still}`} alt="" loading="lazy" className="aspect-video w-full bg-black object-contain" />;
    const src = item.kind === "technique" || ex.path.startsWith("examples/") ? `${assets}${ex.path}` : `${assets}lib/${ex.path}`;
    return <DemoFrame src={src} title={item.name} active={active} />;
  }
  if (ex.type === "still") return <img src={`${assets}lib/${ex.path}`} alt="" loading="lazy" className="aspect-video w-full bg-black object-contain" />;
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

const filled = (f?: FieldValue) => Boolean(f && (f.id || f.value?.trim() || f.length));

const emptyStage = (stage: Stage): StageState => (FIELD_STAGES.includes(stage) ? { fields: {} } : stage === "evidence" ? { sections: {} } : { choices: [] });

// The offered openings that suit the outline's shape. With exactly one, the film opens that way without asking.
function openingsFor(session: Session, outline: Outline) {
  return session.stages.outline.options.filter((o) => o.item?.shapes?.includes(outline.shape));
}

type Question = { id: string; label: string; title: string; answered: boolean; automatic?: boolean; section?: Section };

// The guide, progress and review all use the same list. Automatic choices can be inspected without
// requiring a confirmation. A custom direction can answer a whole stage.
function questionsFor(stage: Stage, s: StageState, session: Session, outline: Outline | null): Question[] {
  const question = { id: stage, label: LABEL[stage], title: QUESTION[stage], answered: Boolean(s.choices?.length) };
  if (s.settled) return [{ ...question, answered: true, automatic: true }];
  if (stage === "visual") return [{ ...question, answered: Boolean(s.custom || s.choices?.some((id) => visualRole(session, id) === "direction")) }];
  if (FIELD_STAGES.includes(stage)) {
    return session.fields[stage as "audio" | "delivery"].map((field) => {
      const current = s.fields?.[field.name];
      const item = field.options.find((o) => o.id === current?.id);
      const automatic = (!current && field.name === "duration" && outline?.lengths.length === 1)
        || Boolean(current?.value && !current.id && ["remembered", "request"].includes(current.source));
      const details = item?.needsText ? current?.value?.trim() : item?.needsTrack ? current?.measured?.path : true;
      return { id: field.name, label: field.label, title: FIELD_QUESTION[field.name] ?? field.label,
        automatic, answered: Boolean(automatic || (filled(current) && details)) };
    });
  }
  if (stage === "outline") {
    const order = { ...question, answered: Boolean(outline || s.custom) };
    if (!outline) return [order];
    const count = openingsFor(session, outline).length;
    return [order, { id: "opening", label: "Opening", title: "How should it open?",
      answered: Boolean(s.choices?.length || count <= 1 || s.custom), automatic: count <= 1 && !s.choices?.length && !s.custom }];
  }
  if (stage === "evidence" && outline) {
    return outline.sections.map((section) => ({
      id: `part-${section.id}`, label: section.heading, title: section.heading, section,
      automatic: section.evidence.length <= 1, answered: section.evidence.length <= 1 || Boolean(s.sections?.[section.id]?.length),
    }));
  }
  return [question];
}

function openDecisions(stage: Stage, s: StageState, session: Session, outline: Outline | null): string[] {
  return s.custom ? [] : questionsFor(stage, s, session, outline).filter((q) => !q.answered).map((q) => q.label);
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

function reviewAnswers(stage: Stage, session: Session, state: WizardState, names: (id: string) => string) {
  const s = state.stages[stage];
  const outline = outlineOf(session, state);
  const questions = questionsFor(stage, s, session, outline);
  const answers: { id: string; label: string; text: string; source?: string; section?: Section }[] = [];
  const add = (q: Question, text?: string, source?: string) => {
    answers.push({ id: q.id, label: q.label, text: text || "", source: source && SOURCE_WORDS[source], section: q.section });
  };
  if (s.settled) {
    add(questions[0], s.value, s.source);
    return answers;
  }
  if (FIELD_STAGES.includes(stage)) {
    for (const q of questions) {
      const field = s.fields?.[q.id];
      if (s.custom && !filled(field)) continue;
      const cut = q.id === "duration" && outline?.lengths.find((l) => l.id === field?.length || (!field && q.automatic));
      if (cut) {
        const timed = lengthOf(cut, paceFor(chosenVoice(session, state), session.context.paces));
        add(q, `${formatSeconds(timed.total)} (${cut.covers})`, field?.source ?? "only");
      } else if (q.id === "voice" && field?.value) add(q, spokenName(field.value), field.source);
      else if (field?.measured?.path) add(q, fileName(field.measured.path), field.source);
      else add(q, [field?.id && names(field.id), field?.value].filter(Boolean).join(", "), field?.source);
    }
  } else if (stage === "outline" && outline) {
    add(questions[0], outline.title, s.source);
    const opening = questions[1];
    const id = opening.automatic ? openingsFor(session, outline)[0]?.id : s.choices?.[0];
    if (!opening.automatic || id) add(opening, s.custom || (id && names(id)), opening.automatic ? "only" : undefined);
    return answers;
  } else if (stage === "visual") {
    for (const role of ["direction", "styling", "component"] as const) {
      const picked = s.choices?.filter((id) => visualRole(session, id) === role).map(names) ?? [];
      if (role === "direction") add(questions[0], [picked.join(", "), s.custom].filter(Boolean).join(". "), s.source);
      else if (picked.length) add({ ...questions[0], label: VISUAL_LABEL[role] }, picked.join(", "), s.source);
    }
    return answers;
  } else if (stage === "evidence" && outline) {
    outline.sections.forEach((section, i) => {
      const picked = s.sections?.[section.id] ?? [];
      if (s.custom && !picked.length) return;
      const ids = picked.length || section.evidence.length !== 1 ? picked : section.evidence;
      add(questions[i], section.evidence.length ? ids.map(names).join(", ") : "Narration only");
    });
  } else {
    add(questions[0], [s.choices?.map(names).join(", "), s.custom].filter(Boolean).join(". "), s.source);
    return answers;
  }
  if (s.custom) add({ ...questions[0], label: "Direction", section: undefined }, s.custom, s.source);
  return answers;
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

// Review threads are scoped to each document. Carry only the playhead position across pages.
function useStageMotion(progress: number | null) {
  React.useLayoutEffect(() => {
    if (progress === null) return;
    let previous: string | null;
    try {
      previous = sessionStorage.getItem("creative:stage");
      sessionStorage.setItem("creative:stage", String(progress));
    } catch (error) {
      if (error instanceof DOMException && (error.name === "SecurityError" || error.name === "QuotaExceededError")) return;
      throw error;
    }
    const from = Number(previous);
    if (!previous || !Number.isFinite(from) || from === progress || reducedMotion()) return;
    const easing = "cubic-bezier(0.2, 0, 0, 1)";
    document.querySelector(".stage-cursor")?.animate(
      [{ transform: `scaleX(${from})` }, { transform: `scaleX(${progress})` }], { duration: 320, easing });
    document.querySelector(".studio main > section, .question")?.animate(
      [{ opacity: 0, transform: `translateX(${Math.sign(progress - from) * 20}px)` }, { opacity: 1, transform: "none" }],
      { duration: 260, easing },
    );
  }, [progress]);
}

export function App({ step: stepName }: { step: Step }) {
  const [session, setSession] = React.useState<Session | null>(null);
  const [state, setState] = React.useState<WizardState | null>(null);
  const [known, setKnown] = React.useState<Record<string, Item>>({});
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const [completeError, setCompleteError] = React.useState<string | null>(null);
  const [completing, setCompleting] = React.useState(false);
  const [notices, setNotices] = React.useState<string[]>([]);
  const saveTimer = React.useRef<number | undefined>(undefined);
  const latest = React.useRef<WizardState | null>(null);
  const [part, setPart] = React.useState(() => location.hash.slice(1));
  const editing = new URLSearchParams(location.search).has("edit");
  const outline = session && state ? outlineOf(session, state) : null;
  const questions = session && state && stepName !== "summary" ? questionsFor(stepName, state.stages[stepName], session, outline) : [];
  const question = questions.find((q) => q.id === part) ?? questions[0];
  const position = questions.indexOf(question);
  const here = STEPS.indexOf(stepName);
  const progress = stepName === "summary" ? 1 : (here + (position + 1) / (stepName === "outline" ? 3 : questions.length + 1)) / STAGES.length;
  useStageMotion(session && state ? progress : null);
  React.useEffect(() => {
    const restore = () => setPart(location.hash.slice(1));
    const refresh = (event: PageTransitionEvent) => { if (event.persisted) location.reload(); };
    window.addEventListener("popstate", restore);
    window.addEventListener("pageshow", refresh);
    return () => { window.removeEventListener("popstate", restore); window.removeEventListener("pageshow", refresh); };
  }, []);
  React.useLayoutEffect(() => {
    if (!part) return;
    document.querySelector<HTMLElement>(".question h2")?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [part]);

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
        if (stepName === "audio" && ["#rhythm", "#sound", "#mix"].includes(location.hash)) {
          setPart("music");
          history.replaceState(history.state, "", "#music");
        } else if (stepName !== "summary" && !location.hash) {
          const questions = questionsFor(stepName, s.state.stages[stepName], s, outlineOf(s, s.state));
          const first = editing || !s.write || stepName === "outline" ? questions[0]
            : questions.find((q) => !q.answered) ?? questions.find((q) => !q.automatic) ?? questions[0];
          if (first) {
            setPart(first.id);
            history.replaceState(history.state, "", `#${first.id}`);
          }
        }
        const items: Item[] = [];
        for (const stage of STAGES) for (const o of s.stages[stage].options) if (o.item) items.push(o.item);
        for (const stage of FIELD_STAGES) for (const f of s.fields[stage as "audio" | "delivery"] ?? []) items.push(...f.options);
        remember(items);
        const have = new Set(items.map((i) => i.id));
        const missing = chosenIds(s.state).filter((id) => !have.has(id));
        Promise.all(missing.map((id) => api<Item>(`/_creative/api/item?id=${encodeURIComponent(id)}`).catch(() => null))).then(remember);
      })
      .catch((e: Error) => setLoadError(e.message));
  }, [remember, stepName, editing]);

  // Each stage reads its own session. Send pending edits before navigating, in the same order as autosaves.
  const saveTicket = React.useRef(0);
  const navigation = React.useRef(0);
  const saveChain = React.useRef(Promise.resolve(true));
  const flush = React.useCallback((keepalive = false, retry = false) => {
    if (saveTimer.current === undefined && !retry) return saveChain.current;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    const ticket = saveTicket.current;
    const body = latest.current;
    saveChain.current = saveChain.current
      .then(() => api<{ saved: boolean }>("/_creative/api/state", { method: "PUT", body, keepalive }))
      .then(({ saved }) => {
        if (!saved) throw new Error("The wizard did not confirm the save. Try again.");
        if (ticket === saveTicket.current) setSaveError(null);
        return true;
      })
      .catch((e: Error) => {
        if (ticket === saveTicket.current) setSaveError(e.message);
        return false;
      })
      .finally(() => { if (ticket === saveTicket.current) setSaving(false); });
    return saveChain.current;
  }, []);

  React.useEffect(() => {
    const onHide = () => { void flush(true); };
    const onVisibility = () => { if (document.visibilityState === "hidden") onHide(); };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => { window.removeEventListener("pagehide", onHide); document.removeEventListener("visibilitychange", onVisibility); };
  }, [flush]);

  // Only the owner's link can change the direction, and only until it is sent; reviewers see the same pages read-only.
  const writable = Boolean(session?.write && !session.completed && !done);

  // A pick can make a later pick no longer fit; that later decision reopens and the reason is shown.
  const setStage = (stage: Stage, value: StageState) => {
    const base = latest.current ?? state;
    if (!base || !session || !writable) return;
    const proposed = { ...base, stages: { ...base.stages, [stage]: value } };
    const { state: cascaded, notices: changed } = followOutline(base, proposed, session, known);
    const { state: next, notices: reopened } = reconcile(cascaded, known, session);
    latest.current = next;
    setState(next);
    ++navigation.current;
    ++saveTicket.current;
    window.clearTimeout(saveTimer.current);
    setSaving(true);
    saveTimer.current = window.setTimeout(flush, 250);
    setNotices([...changed, ...reopened]);
  };

  const navigate = async (url: string) => {
    const request = ++navigation.current;
    const saved = await flush(false, Boolean(saveError) && !saving);
    if (request !== navigation.current) return;
    if (!saved) return window.scrollTo({ top: 0 });
    if (url.startsWith("#")) {
      history.pushState(null, "", url);
      setPart(url.slice(1));
    } else window.location.assign(url);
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
    return <div className="studio-loading flex items-center py-12 text-muted-foreground"><Loader2 className="mr-2 size-5 animate-spin" />Opening the creative wizard</div>;
  }

  const names = (id: string) => {
    const item = known[id];
    if (!item) return id;
    return item.kind === "brandkit" || item.kind === "design-system" ? `${item.name} (${KIND_WORDS[item.kind]})` : item.name;
  };
  const stepLabel = (step: Step) => (step === "summary" ? "Review" : LABEL[step]);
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

  const rows = () => STAGES.map((stage) => ({ stage, answers: reviewAnswers(stage, session, state, names) }));

  const sent = done || session.completed;
  const statusLine = sent ? "" : !session.write ? "Read only"
    : saving ? "Saving" : saveError ? "Not saved" : "Saved";

  const custom = stepName !== "summary" && Boolean(state.stages[stepName].custom?.trim());
  const visible = (q: Question) => !writable || !q.automatic;
  const nextQuestion = (!custom || !writable || (stepName === "outline" && outline)) && (editing
    ? questions.find((q) => q.id !== question.id && !q.answered)
    : questions.slice(position + 1).find(visible) ?? (writable && questions.slice(0, position).find((q) => !q.answered)));
  const next = editing ? "summary" : STAGES.slice(here + 1).find((stage) =>
    (!writable || (!state.stages[stage].settled && !state.stages[stage].custom))
    && questionsFor(stage, state.stages[stage], session, outline).some(visible)) ?? "summary";
  const previousQuestion = !editing && questions.slice(0, position).reverse().find(visible);
  const previous = STAGES.slice(0, here).reverse().flatMap((stage) => {
    const s = state.stages[stage];
    const parts = questionsFor(stage, s, session, outline).filter(visible);
    const last = s.custom ? parts[0] : parts.at(-1);
    return last ? [{ stage, id: last.id }] : [];
  })[0];
  const goToQuestion = (id: string) => {
    if (id !== question.id) void navigate(`#${id}`);
  };
  const title = session.context.title || session.film;
  const openByStage = STAGES.map((stage) => ({ stage, labels: openDecisions(stage, state.stages[stage], session, outline) })).filter((o) => o.labels.length);
  const openCount = openByStage.reduce((n, o) => n + o.labels.length, 0);
  const resume = (stage: Stage) => {
    const missing = questionsFor(stage, state.stages[stage], session, outline).find((q) => !q.answered);
    return pageOf(stage) + (missing ? `#${missing.id}` : "");
  };

  const complete = () => {
    setCompleting(true);
    setCompleteError(null);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    api<{ completed: boolean }>("/_creative/api/complete", { method: "POST", body: { state: latest.current } })
      .then((r) => {
        if (!r.completed) throw new Error("The wizard did not confirm delivery.");
        setDone(true);
      })
      .catch((e: Error & { status?: number }) => setCompleteError(e.status === 409 ? "This direction was already sent to Technical Demo." : e.message))
      .finally(() => setCompleting(false));
  };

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
        <SummaryList rows={rows()} />
      </section>
    );
  } else if (stepName === "summary") {
    body = (
      <section className="space-y-5">
        <h2 className="text-2xl font-semibold">Your creative direction</h2>
        <SummaryList
          rows={rows()}
          onEdit={writable && !completing ? (stage, id) => void navigate(`${pageOf(stage)}?edit#${id}`) : undefined}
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
          known={known}
          remember={remember}
          blockedBy={blockedBy}
          state={state}
          question={question}
          position={position}
          count={questions.length}
        />
      </fieldset>
    );
  }

  return (
    <div className="studio mx-auto min-h-screen max-w-7xl px-4 pt-3 md:px-8">
      <header className="review-ui">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <h1 className="film-title"><Clapperboard aria-hidden />{title}</h1>
          <div className="page-tools flex flex-wrap items-center gap-3 text-sm">
            {stepName !== "summary" && (!editing || nextQuestion || (!question.answered && !custom)) ? <Button variant="ghost" onClick={() => void navigate(pageOf("summary"))}>Review brief</Button> : null}
            <CommentsButton />
            <ShareHost />
          </div>
        </div>
        <div className="stage-track" role="progressbar" aria-label="Position in the brief"
          aria-valuenow={Math.round(progress * 100)} aria-valuetext={stepName === "summary" ? "Review" : `${stepLabel(stepName)}, ${here + 1} of ${STAGES.length}`}>
          <span className="stage-cursor" style={{ transform: `scaleX(${progress})` }} />
        </div>
      </header>

      <main className="min-w-0">
        {banners}
        {body}
      </main>

      <div className="wizard-tray review-ui">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 md:px-8">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 text-sm">
            {sent ? <span>Sent to Technical Demo</span>
              : previousQuestion ? <Button variant="ghost" onClick={() => goToQuestion(previousQuestion.id)}>Back</Button>
              : previous && !editing ? <Button variant="ghost" disabled={completing} onClick={() => void navigate(`${pageOf(previous.stage)}#${previous.id}`)}>Back</Button> : null}
            {stepName === "summary" && openCount && !sent ? <span>{openCount} decision{openCount === 1 ? "" : "s"} remaining</span> : null}
            <span className="text-muted-foreground" aria-live="polite">{statusLine}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {stepName !== "summary" ? (
              <Button className="continue" disabled={writable && !question.answered && !custom}
                onClick={() => nextQuestion ? goToQuestion(nextQuestion.id) : void navigate(pageOf(next))}>
                {nextQuestion ? (stepName === "evidence" ? "Next scene" : `Next: ${nextQuestion.label}`) : next === "summary" ? "Review the brief" : `Next: ${stepLabel(next)}`}
              </Button>
            ) : openCount && writable ? (
              <Button className="continue" onClick={() => void navigate(resume(openByStage[0].stage))}>Finish {LABEL[openByStage[0].stage]}</Button>
            ) : writable ? (
              <Button
                onClick={complete}
                className="continue" reason={completing ? "Sending" : null}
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

// Keep the spec site's comments panel and count, with its trigger beside Share.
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
function SummaryList({ rows, onEdit }: {
  rows: { stage: Stage; answers: ReturnType<typeof reviewAnswers> }[];
  onEdit?: (stage: Stage, id: string) => void;
}) {
  const pending = rows.flatMap(({ stage, answers }) => answers.filter((a) => !a.text).map((a) => ({ ...a, stage })));
  return (
    <ul className="divide-y">
      {rows.filter(({ answers }) => answers.some((a) => a.text)).map(({ stage, answers }) => (
        <li key={stage} className="grid gap-2 py-3 sm:grid-cols-[10rem_1fr] sm:items-start">
          <h3 className="py-1 font-semibold text-primary">{LABEL[stage]}</h3>
          <div>
            {answers.filter((a) => a.text).map(({ id, label, text, source, section }) => {
              const content = <>
                {label !== LABEL[stage] ? <span className="text-muted-foreground">{label}: </span> : null}
                {text}
                {source ? <span className="ml-2 text-sm text-muted-foreground"> ({source.toLowerCase()})</span> : null}
              </>;
              return <SectionTip key={label + id} section={section}>
                {onEdit ? <button type="button" className="group flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-card"
                  aria-label={`Edit ${label}: ${text}`} onClick={() => onEdit(stage, id)}>
                  <span className="flex-1">{content}</span>
                  <Pencil aria-hidden className="size-3.5 text-primary opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
                </button> : <p className="px-2 py-1" tabIndex={section ? 0 : undefined}>{content}</p>}
              </SectionTip>;
            })}
          </div>
        </li>
      ))}
      {pending.length ? (
        <li className="grid gap-2 py-3 sm:grid-cols-[10rem_1fr] sm:items-start">
          <h3 className="py-1 font-semibold text-primary">Still open</h3>
          <div className="px-2 py-1 leading-8 text-muted-foreground">
            {pending.map(({ stage, id, label, section }, i) => (
              <React.Fragment key={`${stage}:${id}`}>
                {i ? ", " : null}
                <SectionTip section={section}>
                  {onEdit ? <button type="button" className="text-left underline-offset-4 hover:text-primary hover:underline"
                    onClick={() => onEdit(stage, id)}>{label}</button> : <span tabIndex={section ? 0 : undefined}>{label}</span>}
                </SectionTip>
              </React.Fragment>
            ))}
          </div>
        </li>
      ) : null}
    </ul>
  );
}

type StageProps = {
  stage: Stage;
  session: Session;
  value: StageState;
  onChange: (v: StageState) => void;
  known: Record<string, Item>;
  remember: (items: Item[]) => void;
  blockedBy: (item: Item, stage: Stage, field?: string) => string | null;
  state: WizardState;
  question: Question;
  position: number;
  count: number;
};

function StageView(props: StageProps) {
  const { stage, session, value, onChange, question, position, count } = props;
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
      </section>
    );
  }
  return (
    <section key={question.id} className="question" data-stage={stage} data-question={question.id}>
      <div className="question-heading">
        <p className="question-index">
          {STAGES.indexOf(stage) + 1} of {STAGES.length} <ChevronRight aria-hidden />
          {LABEL[stage]}
          {count > 1 && question.id !== stage ? <><ChevronRight aria-hidden />{stage === "evidence" ? `Scene ${position + 1} of ${count}` : question.label}</> : null}
        </p>
        <h2 tabIndex={-1}>
          {question.section ? <SectionTip section={question.section}><span tabIndex={0}>{question.title}</span></SectionTip> : question.title}
        </h2>
        {launch.status === "open" && PICKS[stage] && (stage !== "evidence" || (!question.automatic && question.id !== stage)) ? (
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
      {stage !== "motion" && stage !== "visual" && (stage !== "audio" || value.custom) && (stage !== "outline" || !launch.outlines?.length || question.id === "opening") ? (
        <fieldset className="contents" disabled={!session.write || session.completed}>
          <CustomDirection stage={stage} value={value} onChange={onChange}
            required={(stage === "outline" || stage === "evidence") && question.id === stage} />
        </fieldset>
      ) : null}
    </section>
  );
}

function UnavailableNote() {
  return <p className="text-sm text-muted-foreground">Your saved preference couldn't be read. Choose one here.</p>;
}

function CustomDirection({ stage, value, onChange, required = false }: { stage: Stage; value: StageState; onChange: (v: StageState) => void; required?: boolean }) {
  const [writing, setWriting] = React.useState(Boolean(value.custom) || required);
  return (
    <div className="custom-direction space-y-3">
      {writing ? (
        <div className="space-y-2">
          <label className="block font-medium" htmlFor={`custom-${stage}`}>{stage === "outline" && value.outline ? "Your opening" : `Your ${LABEL[stage].toLowerCase()}`}</label>
          <Textarea
            id={`custom-${stage}`}
            value={value.custom ?? ""}
            maxLength={2000}
            placeholder={stage === "outline" ? "Describe how the film starts." : "Add your direction for this stage."}
            onChange={(e) => onChange({ ...value, ...(stage === "outline" && value.outline ? { choices: [] } : {}),
              custom: e.target.value.trim() ? e.target.value : undefined, source: e.target.value ? "user" : value.source })}
          />
        </div>
      ) : null}
      {!required ? <div className="flex flex-wrap gap-2">
        {!writing ? <Button variant="ghost" onClick={() => setWriting(true)}><Pencil />{FIELD_STAGES.includes(stage) || stage === "evidence" ? `Describe all ${LABEL[stage].toLowerCase()} choices` : "Write my own"}</Button> : (
          <Button variant="ghost" onClick={() => { setWriting(false); const { custom: _c, ...rest } = value; onChange(rest); }}><X />Remove my words</Button>
        )}
      </div> : null}
    </div>
  );
}

const DeckSlot = React.createContext({ slot: 0, compact: true });
const SelectContext = React.createContext<{ picked: boolean; preview: boolean; onToggle?: () => void }>({ picked: false, preview: false });

// Hovering a card highlights it and clicking anywhere on it chooses it. Its title is the real toggle button, so
// keyboard and screen reader users reach it there, and controls inside the card, such as a player, keep their clicks.
function SelectCard({ picked, onToggle, onHover, className, children, as: Tag = "li" }: {
  picked: boolean; onToggle?: () => void; onHover?: () => void; className?: string; children: React.ReactNode; as?: "li" | "div";
}) {
  const [preview, setPreview] = React.useState(false);
  const highlight = () => { setPreview(true); onHover?.(); };
  const click = (e: React.MouseEvent) => {
    if (!onToggle || (e.target as HTMLElement).closest("a,button,audio,video[controls],input,textarea,select")) return;
    if (window.getSelection()?.toString()) return;
    onToggle();
  };
  return (
    <SelectContext.Provider value={{ picked, onToggle, preview }}>
      <Tag onClick={click} onMouseEnter={highlight} onFocus={highlight} onMouseLeave={() => setPreview(false)} onBlur={() => setPreview(false)}
        className={cn("relative min-w-0 overflow-hidden rounded-xl border border-transparent bg-card transition-[border-color,background-color,box-shadow]",
        onToggle && "cursor-pointer hover:border-foreground/50 hover:bg-accent/50 has-[[data-select]:focus-visible]:ring-2 has-[[data-select]:focus-visible]:ring-ring",
        picked && "border-primary ring-1 ring-primary hover:border-primary", className)}>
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
  const { slot } = React.useContext(DeckSlot);
  if (!onToggle) return <span className={className}>{children}</span>;
  return (
    <button type="button" data-select tabIndex={slot === 0 ? 0 : -1} aria-pressed={picked} onClick={onToggle} className={cn("text-left focus-visible:outline-none", className)}>
      {children}
    </button>
  );
}

// Keep the slots on an unbounded track. Wrapping changes which outline fills a slot, not its direction of travel.
function Deck({ label, start = 0, children }: { label: string; start?: number; children: React.ReactNode[] }) {
  const count = children.length;
  const ref = React.useRef<HTMLDivElement>(null);
  const [index, setIndex] = React.useState(() => Math.max(0, Math.min(count - 1, start)));
  const [drag, setDrag] = React.useState<number | null>(null);
  const [width, setWidth] = React.useState(0);
  const dragged = React.useRef(false);
  const keyboard = React.useRef(false);
  const turn = React.useCallback((by: number) => {
    if (!by) return;
    keyboard.current = Boolean(ref.current?.contains(document.activeElement));
    setIndex((i) => i + by);
  }, []);
  React.useLayoutEffect(() => {
    const front = ref.current?.querySelector<HTMLElement>("[data-front]");
    if (keyboard.current && !front?.contains(document.activeElement)) front?.querySelector<HTMLElement>("[data-select]")?.focus({ preventScroll: true });
    keyboard.current = false;
  }, [index]);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    setWidth(el.clientWidth);
    return () => observer.disconnect();
  }, [count]);
  const compact = width < 850;
  const card = compact ? Math.min(475, Math.max(0, width - 12)) : Math.min(500, width / 2.86);
  const step = card * 0.96;
  React.useEffect(() => {
    const el = ref.current;
    if (!el || count < 3) return;
    let sum = 0, last = 0;
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      if (e.timeStamp - last < 350) return;
      sum += e.deltaX;
      if (Math.abs(sum) < 40) return;
      turn(Math.sign(sum));
      sum = 0;
      last = e.timeStamp;
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [count, turn]);
  const down = (e: React.PointerEvent) => {
    dragged.current = false;
    if (!e.isPrimary || e.button !== 0 || !step || e.target instanceof HTMLTextAreaElement) return;
    const x = e.clientX;
    const target = e.currentTarget as HTMLElement;
    let lastX = x, lastTime = e.timeStamp, speed = 0;
    const move = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      const moved = m.clientX - x;
      if (!dragged.current && Math.abs(moved) < 6) return;
      if (!dragged.current) {
        dragged.current = true;
        target.setPointerCapture(m.pointerId);
      }
      speed = (m.clientX - lastX) / Math.max(1, m.timeStamp - lastTime);
      lastTime = m.timeStamp;
      lastX = m.clientX;
      setDrag(Math.max(-step, Math.min(step, moved)));
    };
    const up = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      if (!dragged.current) return;
      const coast = m.timeStamp - lastTime < 90 ? speed * 140 : 0;
      if (m.type !== "pointercancel") turn(Math.max(-1, Math.min(1, Math.round((x - lastX - coast) / step))));
      setDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.target instanceof HTMLTextAreaElement) return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    turn(e.key === "ArrowRight" ? 1 : -1);
  };
  if (count < 3) return <div role="group" aria-label={label} className="grid gap-4 sm:grid-cols-2">{children}</div>;
  return (
    <div ref={ref} role="group" aria-roledescription="carousel" aria-label={label}
      onPointerDown={down} onKeyDown={key} onClickCapture={(e) => {
        if (dragged.current && e.detail) { e.stopPropagation(); e.preventDefault(); }
      }}
      className="outline-deck relative grid touch-pan-y select-none grid-cols-1 justify-items-center overflow-clip py-3 [perspective:1800px]">
      {width > 0 && [-2, -1, 0, 1, 2].map((slot) => {
        const i = index + slot;
        const offset = slot + (drag ?? 0) / (step || 1);
        const reach = Math.min(Math.abs(offset), 1);
        const shown = Math.abs(offset) < (compact ? 1 : 1.5);
        return (
          <div key={i} data-front={slot === 0 ? "" : undefined} aria-hidden={!shown || undefined}
            onClickCapture={(e) => { if (e.currentTarget.contains(e.target as Node)) turn(slot); }}
            style={{
              width: card,
              gridArea: "1 / 1",
              transform: `translateX(${offset * step}px) rotateY(${-Math.sign(offset) * reach * 23}deg) scale(${1 - reach * 0.16})`,
              opacity: shown ? 1 - reach * (compact ? 1 : 0.28) : 0,
              zIndex: 20 - Math.round(Math.abs(offset) * 4),
              pointerEvents: shown ? undefined : "none",
            }}
            className={cn("flex [&>*]:w-full", drag === null && "transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none")}>
            <DeckSlot.Provider value={{ slot, compact }}>{children[((i % count) + count) % count]}</DeckSlot.Provider>
          </div>
        );
      })}
      {compact && width > 0 ? <p className="col-start-1 row-start-2 mt-4 text-sm text-muted-foreground">Drag to compare or use the left and right keys</p> : null}
    </div>
  );
}

function OptionCard({ item, assets, picked, recommended, reason, onToggle, children }: {
  item: Item; assets: string; picked: boolean; recommended?: boolean; reason?: string; onToggle?: () => void; children?: React.ReactNode;
}) {
  return (
    <SelectCard picked={picked} onToggle={onToggle}>
      <ExampleView item={item} assets={assets} />
      <div className="field-answer space-y-2 p-3">
        <div className={cn("flex flex-wrap items-center gap-2", !item.example && "pr-9")}>
          <SelectTitle className="font-semibold">{item.name}</SelectTitle>
          {KIND_WORDS[item.kind] ? <Badge tip={kindTip(item)}>{KIND_WORDS[item.kind]}</Badge> : null}
          {recommended ? <span className="text-sm text-primary">Recommended</span> : null}
        </div>
        {reason ? <p className="text-sm">{reason}</p> : item.description ? <p className="text-sm text-muted-foreground">{item.description}</p> : null}
      </div>
      {children}
    </SelectCard>
  );
}

function ChoiceStage({ stage, session, value, onChange, known, remember, blockedBy }: StageProps) {
  const [browsing, setBrowsing] = React.useState<VisualRole | "library" | null>(null);
  const visual = stage === "visual";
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
  const primary = visual ? all.filter((o) => visualRole(session, o.id) === "direction") : all;
  const selected = visual ? choices.filter((id) => visualRole(session, id) === "direction") : choices;
  const modifiers = visual ? choices.filter((id) => visualRole(session, id) !== "direction") : [];
  return (
    <>
      <Preview label={LABEL[stage]} options={primary} selected={selected} assets={session.assets} onChoose={toggle} thumbnails playing={!browsing} />
      {!primary.length ? <Empty>{visual ? "Browse film examples or describe the look you want." : "No options were picked for this stage. Search the library or write your own."}</Empty> : null}
      <div className="alternatives">
        <Button variant="ghost" onClick={() => setBrowsing(visual ? "direction" : "library")}><Search />{visual ? "Browse film examples" : "Browse library"}</Button>
        {visual ? <>
          <Button variant="ghost" onClick={() => setBrowsing("styling")}><Palette />{VISUAL_LABEL.styling}</Button>
          <Button variant="ghost" onClick={() => setBrowsing("component")}><Layers />{VISUAL_LABEL.component}</Button>
        </> : null}
        <CustomDirection stage={stage} value={value} onChange={onChange} />
      </div>
      {modifiers.length ? <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        {modifiers.map((id) => {
          const item = known[id];
          const label = KIND_WORDS[item?.kind] ?? VISUAL_LABEL[visualRole(session, id)];
          return <Button key={id} variant="secondary" size="sm" className="h-auto whitespace-normal py-2"
            aria-label={`Remove ${label}: ${item?.name ?? id}`} onClick={() => toggle(id)}>
            {label}: {item?.name ?? id}<X />
          </Button>;
        })}
      </div> : null}
      {browsing ? <LibrarySheet open onOpenChange={(open) => { if (!open) setBrowsing(null); }} role={browsing === "library" ? undefined : browsing}
        stage={stage} session={session} choices={choices} onToggle={toggle} remember={remember} fits={(item) => fits(item, choices.includes(item.id))} /> : null}
    </>
  );
}

function OtherOutline({ text, selected, onChange }: { text: string; selected: boolean; onChange: (text: string) => void }) {
  const front = React.useContext(DeckSlot).slot === 0;
  const input = React.useRef<HTMLTextAreaElement>(null);
  const edit = () => {
    if (!selected && text.trim()) onChange(text);
    input.current?.focus({ preventScroll: true });
  };
  return (
    <SelectCard as="div" picked={selected} onToggle={edit} className="outline-paper write-outline">
      <div className="outline-cover">
        <Pencil aria-hidden />
        <SelectTitle>Other</SelectTitle>
      </div>
      <Textarea ref={input} aria-label="Your outline and opening" placeholder="Write your own outline and opening."
        className={cn("flex-1 resize-none select-text", !front && "pointer-events-none")}
        tabIndex={front ? 0 : -1} maxLength={2000} value={text}
        onChange={(e) => onChange(e.currentTarget.value)} />
    </SelectCard>
  );
}

function Preview({ label, options, selected, assets, onChoose, thumbnails, playing = true }: {
  label: string; options: Option[]; selected: string[]; assets: string; onChoose?: (id: string) => void; thumbnails?: boolean; playing?: boolean;
}) {
  const [preview, setPreview] = React.useState<string>();
  // A hover from before the library opened must not mask the pick made inside it.
  React.useEffect(() => { if (!playing) setPreview(undefined); }, [playing]);
  const active = options.find((o) => o.id === preview) ?? options.find((o) => o.id === selected.at(-1))
    ?? options.find((o) => o.recommended) ?? options[0];
  if (!active?.item) return null;
  return (
    <div className="preview-studio">
      <figure>
        <div className="preview-screen" onClick={onChoose ? () => onChoose(active.id) : undefined}>
          {active.item.example ? <ExampleView item={active.item} assets={assets} active={playing} />
            : <p className="grid aspect-video place-items-center p-6">{active.item.name}</p>}
        </div>
        <figcaption className="preview-caption">
          {options.map(({ id, item, reason }) => (
            <p key={id} aria-hidden={active.id !== id}>{reason || item?.description}</p>
          ))}
        </figcaption>
      </figure>
      <ul className="scroll-thin" aria-label={label}>
        {options.map(({ id, item, recommended, reason }) => (
          <li key={id}>
            <button type="button" aria-pressed={selected.includes(id)} disabled={!onChoose}
              data-preview={active.id === id || undefined}
              aria-description={reason || item?.description}
              onMouseEnter={() => setPreview(id)} onFocus={() => setPreview(id)} onClick={() => onChoose?.(id)}>
              {thumbnails && item?.example ? <span className="preview-thumb"><ExampleView item={item} assets={assets} active={false} /></span> : null}
              <span className="flex flex-1 flex-wrap items-center gap-x-3 font-semibold">
                {item?.name}
                {recommended ? <span className="text-sm font-normal text-primary">Recommended</span> : null}
              </span>
              <Check className={cn("size-4 shrink-0 text-primary", !selected.includes(id) && "invisible")} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SectionTip({ section, label, seconds, children }: {
  section?: Section; label?: string; seconds?: number | null; children: React.ReactElement;
}) {
  const { slot, compact } = React.useContext(DeckSlot);
  if (!section && !label) return children;
  // Rotating a card out from under the pointer need not fire pointerleave.
  return (
    <Tip key={slot} side={compact || label ? "top" : "right"} className="section-tip" content={
      <>
        <div className="section-tip-heading">
          <strong>{label ?? section?.heading}</strong>
          {seconds ? <span>{spokenLength(seconds)}</span> : null}
        </div>
        {section ? <p>{section.says}</p> : null}
      </>
    }>
      {children}
    </Tip>
  );
}

function OutlineParts({ sections, title, length }: { sections: Section[]; title: string; length?: ReturnType<typeof lengthOf> }) {
  const { slot } = React.useContext(DeckSlot);
  return (
    <ol className="outline-parts" aria-label={`${title}, its parts in order`}>
      {sections.map((section, i) => (
        <SectionTip key={section.id} section={section}
          seconds={length?.parts.reduce((sum, p) => p.section === section.id ? sum + (p.seconds ?? 0) : sum, 0)}>
          <li tabIndex={slot === 0 ? 0 : -1}>
            <span className="tabular-nums">{String(i + 1).padStart(2, "0")}</span>
            <span className="font-medium">{section.heading}</span>
          </li>
        </SectionTip>
      ))}
    </ol>
  );
}

function OutlineStage({ stage, session, value, onChange, state, known, remember, blockedBy, question }: StageProps) {
  const [browsing, setBrowsing] = React.useState(false);
  const launch = session.stages.outline;
  const outlines = launch.outlines ?? [];
  const chosen = outlineOf(session, state);
  const [draft, setDraft] = React.useState(!chosen ? value.custom ?? "" : "");
  const [editing, setEditing] = React.useState(Boolean(value.custom && !chosen));
  const write = (text: string) => {
    setDraft(text);
    setEditing(true);
    onChange({ ...value, outline: undefined, choices: [], custom: text.trim() ? text : undefined, source: "user" });
  };
  const choices = value.choices ?? [];
  const opens = (item?: Item | null) => Boolean(item && chosen && item.shapes?.includes(chosen.shape));
  const choose = (id: string) => {
    if (value.outline === id) return;
    setEditing(false);
    const next = outlines.find((o) => o.id === id);
    onChange({ ...value, custom: undefined, outline: id, choices: choices.filter((c) => next && known[c]?.shapes?.includes(next.shape)), source: "user" });
  };
  // A film has one opening, so choosing one replaces the last.
  const toggle = (id: string) => onChange({ ...value, custom: undefined, choices: choices.includes(id) ? [] : [id], source: "user" });
  const fits = (item: Item) => opens(item) && (choices.includes(item.id) || !blockedBy(item, stage));
  const openers = launch.options.filter((o) => o.item && fits(o.item));
  const extra = choices.filter((id) => !launch.options.some((o) => o.id === id)).map((id) => known[id]).filter(Boolean) as Item[];
  const only = openers.length === 1 && !choices.length && !value.custom ? openers[0] : null;
  const pace = paceFor(chosenVoice(session, state), session.context.paces);
  const pickedLength = state.stages.delivery?.fields?.duration?.length;
  return (
    <>
      {question.id === "opening" ? null : outlines.length ? (
        <Deck label="Outlines" start={editing ? outlines.length : Math.max(0, outlines.findIndex((o) => o.id === chosen?.id || (!chosen && o.recommended)))}>
          {[...outlines.map((o, index) => {
            const on = chosen?.id === o.id;
            const length = o.lengths.find((l) => l.id === pickedLength) ?? o.lengths.find((l) => l.recommended) ?? o.lengths[0];
            const timed = length && lengthOf(length, pace);
            return (
              <SelectCard key={o.id} as="div" picked={on} onToggle={() => choose(o.id)} className={`outline-paper cover-${index % 3}`}>
                <div className="outline-cover">
                  {o.recommended ? <span className="recommendation">Recommended</span> : null}
                  <SelectTitle>{o.title}</SelectTitle>
                </div>
                <OutlineParts sections={o.sections} title={o.title} length={timed} />
                {timed ? (
                  <div className="outline-runtime">
                    <div className="flex-1"><LengthBar length={timed} sections={o.sections} /></div>
                    <span className="shrink-0 font-medium tabular-nums">{formatSeconds(timed.total)}</span>
                  </div>
                ) : null}
                {o.reason ? <p className="outline-reason">{o.reason}</p> : null}
              </SelectCard>
            );
          }), <OtherOutline key="custom-outline" text={draft} selected={editing} onChange={write} />]}
        </Deck>
      ) : <Empty>No outline was drafted for this film. Write your own below.</Empty>}
      {chosen && question.id === "opening" ? (
        <>
          <Preview label="Openings" key={chosen.id} options={[...openers, ...extra.map((item) => ({ id: item.id, item }))]}
            selected={only ? [only.id] : choices} assets={session.assets}
            onChoose={only || !session.write || session.completed ? undefined : toggle} />
          {!openers.length && !extra.length ? <Empty>No opening was picked for this outline. Search the library or write your own.</Empty> : null}
          <Button variant="ghost" onClick={() => setBrowsing(true)}><Search />Browse library</Button>
          <LibrarySheet open={browsing} onOpenChange={setBrowsing} stage={stage} session={session} choices={choices} onToggle={toggle} remember={remember} fits={fits} />
        </>
      ) : null}
    </>
  );
}

function EvidenceStage({ stage, session, value, onChange, state, blockedBy, question }: StageProps) {
  const outline = outlineOf(session, state);
  const byId = new Map(session.stages.evidence.options.map((o) => [o.id, o]));
  if (!outline) return <Empty>{state.stages.outline.custom ? "Describe what viewers should see as your outline unfolds." : "Choose an outline first, or describe the evidence in your own words."}</Empty>;
  const toggle = (sectionId: string, id: string) => {
    const current = value.sections?.[sectionId] ?? [];
    const nextIds = current.includes(id) ? current.filter((c) => c !== id) : [...current, id];
    const sections = { ...(value.sections ?? {}) };
    if (nextIds.length) sections[sectionId] = nextIds; else delete sections[sectionId];
    const any = Object.keys(sections).length > 0;
    onChange({ ...value, for: outline.id, sections, source: any || value.custom ? "user" : undefined });
  };
  const active = outline.sections.find((s) => `part-${s.id}` === question.id) ?? outline.sections[0];
  const single = active.evidence.length === 1 && !value.custom;
  const picked = single ? active.evidence : value.sections?.[active.id] ?? [];
  const options = active.evidence.map((id) => byId.get(id))
    .filter((o): o is Option => Boolean(o?.item && (picked.includes(o.id) || !blockedBy(o.item, stage))));
  if (!active.evidence.length) return <Empty>The narration carries this part.</Empty>;
  if (!options.length) return <Empty>These sources conflict with an earlier choice. Describe the evidence below.</Empty>;
  return <Preview label={active.heading} options={options} selected={picked} assets={session.assets}
    onChoose={single ? undefined : (id) => toggle(active.id, id)} />;
}

const PART_COLORS = ["bg-primary", "bg-blue-400/70", "bg-sky-200", "bg-blue-500", "bg-indigo-300"];

// A part takes its section's color, so the same part keeps one color on every card.
function partColor(part: { section?: string }, i: number, sections?: Section[]) {
  const at = sections?.findIndex((s) => s.id === part.section) ?? -1;
  return PART_COLORS[(at >= 0 ? at : i) % PART_COLORS.length];
}

// One segment per part, sized by its seconds, so the film's pacing reads at a glance. Each segment names its part on hover.
function LengthBar({ length, sections, scale }: { length: ReturnType<typeof lengthOf>; sections?: Section[]; scale?: number }) {
  const timed = length.parts.filter((p) => p.seconds);
  if (!timed.length) return null;
  return (
    <div className={cn("flex w-full gap-0.5 overflow-hidden rounded-sm", scale ? "h-5 bg-background" : "h-1.5")} role="img"
      aria-label={`${spokenLength(length.total)}: ${timed.map((p) => `${p.label}, ${spokenLength(p.seconds!)}`).join("; ")}`}>
      {timed.map((part, i) => (
        <SectionTip key={i} section={sections?.find((s) => s.id === part.section)} label={part.label} seconds={part.seconds}>
          <span style={{ flexGrow: part.seconds! }}
            className={cn("min-w-1 basis-0 motion-safe:transition-[flex-grow] motion-safe:duration-300", partColor(part, i, sections))} />
        </SectionTip>
      ))}
      {scale ? <span style={{ flexGrow: Math.max(0, scale - length.total) }} className="basis-0 motion-safe:transition-[flex-grow] motion-safe:duration-300" /> : null}
    </div>
  );
}

function LengthLegend({ length, sections }: { length: ReturnType<typeof lengthOf>; sections?: Section[] }) {
  return (
    <ul className="space-y-1 text-sm">
      {length.parts.map((part, i) => (
        <SectionTip key={`${part.label}-${i}`} section={sections?.find((s) => s.id === part.section)}>
          <li tabIndex={part.section ? 0 : undefined} className="flex items-start gap-2">
            <span aria-hidden className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", partColor(part, i, sections))} />
            <span className="min-w-0 flex-1">{part.label}</span>
            <span className="shrink-0 tabular-nums text-muted-foreground">{part.seconds ? `${part.seconds} s` : ""}</span>
          </li>
        </SectionTip>
      ))}
    </ul>
  );
}

// Items that clash with an earlier pick are hidden, so they leave the count too.
function libraryCount(results: { total: number; items: Item[] }, fits: (item: Item) => boolean) {
  const count = results.total - (results.items.length - results.items.filter(fits).length);
  return `${count} item${count === 1 ? "" : "s"}`;
}

function LibrarySheet({ open, onOpenChange, stage, session, choices, onToggle, remember, fits, role }: {
  open: boolean; onOpenChange: (v: boolean) => void; stage: Stage; session: Session; choices: string[];
  role?: VisualRole;
  onToggle: (id: string) => void; remember: (items: Item[]) => void; fits: (item: Item) => boolean;
}) {
  const [query, setQuery] = React.useState("");
  const [preview, setPreview] = React.useState<string>();
  const [results, setResults] = React.useState<{ total: number; items: Item[] } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const searchTicket = React.useRef(0);
  // Only the newest search may update the results, so a slow earlier query never overwrites a later one.
  const run = React.useCallback((q: string, offset: number) => {
    const ticket = ++searchTicket.current;
    setLoading(true);
    api<{ total: number; items: Item[] }>(`/_creative/api/search?stage=${stage}${role ? `&role=${role}` : ""}&q=${encodeURIComponent(q)}&limit=24&offset=${offset}`)
      .then((r) => {
        if (ticket !== searchTicket.current) return;
        remember(r.items);
        setResults((prev) => (offset && prev ? { total: r.total, items: [...prev.items, ...r.items] } : r));
        setError(null);
      })
      .catch((e: Error) => { if (ticket === searchTicket.current) setError(e.message); })
      .finally(() => { if (ticket === searchTicket.current) setLoading(false); });
  }, [stage, role, remember]);
  React.useEffect(() => {
    if (!open) return;
    setLoading(true);
    const t = window.setTimeout(() => run(query, 0), 200);
    return () => window.clearTimeout(t);
  }, [open, query, run]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title={role ? VISUAL_LABEL[role] : `The whole ${LIBRARY_NOUN[stage]} library`}
        description={role ? VISUAL_HELP[role] : stage === "outline" ? "Choose one opening." : PICKS[stage] ?? ""} className="sm:max-w-3xl">
        <div className="space-y-4">
          <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={role === "styling" ? "Search by name, for example: GitHub" : "Search, for example: kinetic type"} aria-label="Search the library" maxLength={200} />
          {error ? <p role="alert" className="text-red-300">{error}</p> : null}
          <p className="text-sm text-muted-foreground" aria-live="polite">{loading ? "Searching" : results ? libraryCount(results, fits) : ""}</p>
          <ul className="grid gap-4 sm:grid-cols-2">
            {(results?.items ?? []).filter(fits).map((item) => {
              const suggestion = role && session.stages.visual.options.find((o) => o.id === item.id);
              const description = suggestion?.reason || item.description;
              return (
                <SelectCard key={item.id} picked={choices.includes(item.id)} onToggle={() => onToggle(item.id)} className="bg-background"
                  onHover={() => setPreview(item.id)}>
                  <ExampleView item={item} assets={session.assets} active={preview === item.id ? undefined : false} />
                  <div className="space-y-2 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <SelectTitle className="font-semibold">{item.name}</SelectTitle>
                      {KIND_WORDS[item.kind] ? <Badge tip={kindTip(item)}>{KIND_WORDS[item.kind]}</Badge> : null}
                      {suggestion?.recommended ? <span className="text-sm text-primary">Recommended</span> : null}
                      {item.category ? <Badge tip={`The library's own group for this ${(KIND_WORDS[item.kind] ?? "entry").toLowerCase()}.`}>{item.category}</Badge> : null}
                    </div>
                    {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
                  </div>
                </SelectCard>
              );
            })}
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

type MusicEstimate = { seconds: number; estimatedUsd: number; configured: boolean; quote: string; pending?: string; warning?: string; track?: Measured };

function MusicSample({ direction }: { direction: string }) {
  const [result, setResult] = React.useState<MusicEstimate>();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const estimate = React.useCallback(() => api<MusicEstimate>("/_creative/api/music-sample", { method: "POST", body: { direction } }),
    [direction]);
  React.useEffect(() => {
    // A quote reads the local cache only. Generation requires a separate click.
    const timer = window.setTimeout(() => {
      estimate().then(setResult).catch((e: Error) => setError(e.message));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [estimate]);
  const generate = async () => {
    if (!result || result.pending || busy) return;
    setBusy(true);
    setError("");
    try {
      setResult(await api<MusicEstimate>("/_creative/api/music-sample", {
        method: "POST", body: { direction, approval: result.quote },
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Music generation failed.");
      // The server holds a request that may have been charged, so the old quote must not arm another one.
      setResult(await estimate().catch(() => undefined));
    } finally {
      setBusy(false);
    }
  };
  if (result?.track?.path) return <div className="space-y-1">
    <TrackPlayer path={result.track.path} seconds={result.track.seconds} />
    {result.warning ? <p role="status" className="text-sm text-amber-200">{result.warning}</p> : null}
  </div>;
  return (
    <div className="flex flex-wrap items-center gap-3" aria-live="polite">
      {result?.pending ? (
        error ? null : <span role="status" className="text-sm text-amber-200">
          An earlier sample request for this prompt may have been charged. Check your ElevenLabs history, then delete {result.pending} and reload this page to allow another request.
        </span>
      ) : result?.configured ? <>
        <Button size="sm" variant="secondary" onClick={generate} disabled={busy}>
          {busy ? <><Loader2 className="animate-spin" />Generating sample</> : `Generate ${result.seconds}s sample`}
        </Button>
        <span className="text-sm text-muted-foreground">
          About ${result.estimatedUsd.toFixed(2)} USD. Only the prompt goes to ElevenLabs.
        </span>
      </> : result ? <Tip content="Set ELEVENLABS_API_KEY on this computer and restart the wizard.">
        <span tabIndex={0} className="text-sm text-muted-foreground underline decoration-dotted underline-offset-4">Connect ElevenLabs to hear a sample.</span>
      </Tip> : null}
      {error ? <span role="alert" className="text-sm text-red-300">{error}</span> : null}
    </div>
  );
}

function MusicPrompt({ current, session, onChange }: { current: FieldValue; session: Session; onChange: (value: FieldValue) => void }) {
  const [editing, setEditing] = React.useState(false);
  const direction = current.direction?.trim() || session.musicDirection;
  const eleven = current.id === ELEVEN_MUSIC;
  if (current.measured?.path) return <TrackPlayer path={current.measured.path} seconds={current.measured.seconds} />;
  if (!session.write || session.completed) return null;
  return (
    <div className="space-y-2 px-3 pb-3" onClick={(e) => e.stopPropagation()}>
      {editing ? <Textarea autoFocus aria-label={eleven ? "Eleven Music prompt" : "Suno prompt"} className="min-h-16"
        rows={2} maxLength={500} value={current.direction ?? session.musicDirection}
        placeholder={session.musicDirection} onChange={(e) => onChange({ ...current, direction: e.target.value })} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="ghost" aria-expanded={editing} tip={editing ? undefined : direction}
          onClick={() => {
            if (editing && !current.direction?.trim()) onChange({ ...current, direction: undefined });
            setEditing(!editing);
          }}>
          {editing ? <><Check />Done</> : <><Pencil />Edit prompt</>}
        </Button>
        {eleven ? <MusicSample key={direction} direction={direction} /> : null}
      </div>
    </div>
  );
}

function FieldStage({ stage, session, value, onChange, blockedBy, state, question }: StageProps) {
  const fields = session.fields[stage as "audio" | "delivery"] ?? [];
  const setField = (name: string, entry: FieldValue | null) => {
    const next = { ...(value.fields ?? {}) };
    if (entry) next[name] = entry; else delete next[name];
    onChange({ ...value, fields: next });
  };
  return (
    <div className="field-stage">
      {fields.filter((field) => field.name === question.id).map((field) => {
        const current = value.fields?.[field.name];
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
          <fieldset key={field.name} className="min-w-0 space-y-3">
            <legend className="sr-only">{field.label}</legend>
            {isUnavailable ? <UnavailableNote /> : null}
            {current && !current.id && current.value ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-medium">{field.name === "voice" ? spokenName(current.value) : current.value}</span>
                {SOURCE_WORDS[current.source] ? <span className="text-sm text-muted-foreground">{SOURCE_WORDS[current.source]}</span> : null}
                <Button size="sm" variant="outline" onClick={() => setField(field.name, null)}><Pencil />Change</Button>
              </div>
            ) : (
              <ul className={field.name === "format" ? "grid gap-4 sm:grid-cols-3" : "field-options"} role="group" aria-label={field.label}>
                {launched.map((track) => (
                  <SuppliedTrack key={track.path} track={track} picked={launchedPick && current?.value === track.path}
                    onToggle={() => setField(field.name, launchedPick && current?.value === track.path ? null
                      : { source: "user", id: SUPPLIED_TRACK, value: track.path, measured: track })} />
                ))}
                {field.options.filter((item) => pickedItem?.id === item.id || !blockedBy(item, stage, field.name)).map((item) => (
                  <OptionCard key={item.id} item={item} assets={session.assets} picked={pickedItem?.id === item.id}
                    reason={item.id === SUPPLIED_TRACK && launched.length ? "Choose a different audio file."
                      : item.id === SUNO ? item.description : session.stages[stage].fieldReasons?.[item.id]}
                    onToggle={() => setField(field.name, pickedItem?.id === item.id ? null : { source: "user", id: item.id })}>
                    {(item.id === ELEVEN_MUSIC || item.id === SUNO) && current?.id === item.id ? (
                      <MusicPrompt current={current} session={session} onChange={(v) => setField(field.name, v)} />
                    ) : null}
                  </OptionCard>
                ))}
              </ul>
            )}
            {current && pickedItem?.needsText ? (
              <Input
                aria-label={`${field.label} details`}
                value={current.value ?? ""}
                maxLength={2000}
                placeholder={field.name === "voice" ? "Which voice, by name" : "Your note for the editor"}
                onChange={(e) => setField(field.name, { ...current, value: e.target.value })}
              />
            ) : null}
            {current && pickedItem?.needsTrack ? (
              <TrackInput value={current} onChange={(v) => setField(field.name, v)} />
            ) : null}
          </fieldset>
        );
      })}
      {stage === "delivery" && question.id === "viewing" && session.context.audience ? (
      <p className="mt-5 text-sm text-muted-foreground">{session.context.audience}</p>
      ) : null}
    </div>
  );
}

// Preview each cut on the same time scale. Browsing a duration never changes the brief.
function LengthField({ label, current, options, sections, noOutline, pace, onChange }: {
  label: string; current?: FieldValue; options: LengthOption[]; sections?: Section[]; noOutline?: boolean; pace: Pace | null; onChange: (v: FieldValue | null) => void;
}) {
  const [writing, setWriting] = React.useState(Boolean(current && !current.length && current.value));
  const [preview, setPreview] = React.useState<string>();
  // One length on offer is the film's length, unless the user writes their own.
  const single = options.length === 1 && !(current && !current.length);
  const cuts = options.map((option) => ({ option, length: lengthOf(option, pace) }));
  const shown = cuts.find((cut) => cut.option.id === (preview ?? current?.length))
    ?? cuts.find((cut) => cut.option.recommended) ?? cuts[0];
  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="sr-only">{label}</legend>
      {noOutline && !options.length ? <p className="text-sm text-muted-foreground">Each length is built from the outline's parts. Choose an outline first, or write your own length.</p> : null}
      <ul className="flex flex-wrap gap-3" role="group" aria-label={label}
        onMouseLeave={() => setPreview(undefined)} onBlur={() => setPreview(undefined)}>
        {cuts.map(({ option, length }) => {
          const on = single || current?.length === option.id;
          return (
            <SelectCard key={option.id} picked={on} className="flex flex-wrap items-center gap-x-3 py-2 pl-4 pr-12"
              onHover={() => setPreview(option.id)}
              onToggle={single ? undefined : () => { setWriting(false); onChange(on ? null : { source: "user", length: option.id }); }}>
              <SelectTitle className="text-xl font-semibold tabular-nums">{formatSeconds(length.total)}</SelectTitle>
              {option.recommended ? <span className="text-sm text-primary">Recommended</span> : null}
            </SelectCard>
          );
        })}
      </ul>
      {shown && !writing ? (
        <div className="space-y-3 rounded-xl bg-card p-5">
          <div className="flex items-baseline gap-4">
            <strong className="text-2xl tabular-nums">{formatSeconds(shown.length.total)}</strong>
            <span>{shown.option.reason || shown.option.covers}</span>
          </div>
          <LengthBar length={shown.length} sections={sections} scale={Math.max(...cuts.map((cut) => cut.length.total))} />
          <LengthLegend length={shown.length} sections={sections} />
          {shown.length.timedAt ? <p className="text-sm text-muted-foreground">{shown.length.timedAt}.</p> : null}
        </div>
      ) : null}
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
      <Badge tip={LUFS_TIP}>Loudness {known(m.lufs) ? `${m.lufs!.toFixed(1)} LUFS` : "unknown"}</Badge>
      <Badge tip={DBTP_TIP}>True peak {known(m.truePeak) ? `${m.truePeak!.toFixed(1)} dBTP` : "unknown"}</Badge>
    </p>
  );
}

function TrackPlayer({ path, seconds }: { path: string; seconds?: number }) {
  const ref = React.useRef<HTMLAudioElement>(null);
  const [peaks, setPeaks] = React.useState<number[]>([]);
  const [playing, setPlaying] = React.useState(false);
  const [time, setTime] = React.useState(0);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    let current = true;
    api<number[]>(`/_creative/api/peaks?path=${encodeURIComponent(path)}`)
      .then((bars) => { if (current) setPeaks(bars); })
      .catch((e: Error) => { if (current) setError(`Waveform unavailable: ${e.message}`); });
    return () => { current = false; };
  }, [path]);
  const duration = seconds || 0;
  const max = Math.max(1, ...peaks);
  const name = /[\\/]Sample-[a-f0-9]{64}\.mp3$/.test(path) ? "Eleven Music sample" : fileName(path);
  return (
    <div>
      <audio ref={ref} controls className="native-track w-full" aria-label={name} preload="metadata" src={trackSrc(path)}
        onPlay={(e) => {
          for (const audio of document.querySelectorAll("audio")) if (audio !== e.currentTarget) audio.pause();
          setPlaying(true);
        }}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onError={() => setError("This browser could not play the track.")} />
      <div className="track-controls flex items-center gap-3">
        <button type="button" className="tap rounded-full bg-secondary p-2 hover:bg-accent" aria-label={`${playing ? "Pause" : "Play"} ${name}`}
          onClick={() => {
            const audio = ref.current!;
            if (audio.paused) audio.play().catch((e: Error) => setError(`Playback failed: ${e.message}`));
            else audio.pause();
          }}>
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </button>
        <div className="relative flex h-10 min-w-0 flex-1 items-center gap-px">
          {peaks.map((peak, i) => (
            <span key={i} aria-hidden className={cn("flex-1 rounded-sm", i * duration < time * peaks.length ? "bg-primary" : "bg-muted-foreground")}
              style={{ height: `${Math.max(4, 98 * peak / max)}%` }} />
          ))}
          <input type="range" aria-label={`Seek ${name}`} min={0} max={duration} step={0.1} value={time}
            aria-valuetext={`${formatSeconds(time)} of ${formatSeconds(duration)}`}
            className={cn("absolute inset-0 h-full w-full cursor-pointer accent-primary", peaks.length && "opacity-0 focus-visible:opacity-100")}
            onChange={(e) => { ref.current!.currentTime = e.currentTarget.valueAsNumber; }} />
        </div>
        <span className="text-xs tabular-nums">{formatSeconds(time)} / {formatSeconds(duration)}</span>
      </div>
      {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
    </div>
  );
}

function SuppliedTrack({ track, picked, onToggle }: { track: Measured; picked: boolean; onToggle: () => void }) {
  const path = track.path ?? "";
  return (
    <SelectCard picked={picked} onToggle={onToggle} className="space-y-2 p-3">
      <SelectTitle className="break-all pr-10 font-semibold">{fileName(path)}</SelectTitle>
      <TrackPlayer path={path} seconds={track.seconds} />
      <TrackFacts m={track} />
    </SelectCard>
  );
}

const AUDIO_ACCEPT = "audio/*,.wav,.mp3,.m4a,.aac,.flac,.ogg,.opus";

// A browser never reveals a chosen file's full path, so a picked file is uploaded to the wizard, which keeps it
// beside the launch file and measures it. A typed path is measured where it is.
function TrackInput({ value, onChange }: { value: FieldValue; onChange: (v: FieldValue) => void }) {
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
      <p className="font-medium">Choose the track</p>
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
          <TrackPlayer key={m.path} path={m.path} seconds={m.seconds} />
          <TrackFacts m={m} />
        </div>
      ) : null}
    </div>
  );
}
