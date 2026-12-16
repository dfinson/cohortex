# Creative direction wizard

The installer places the wizard and its library index in
`~/.cohortex/creative-wizard/`. The library joins a pinned OpenMotion revision
(templates, creative skills, design systems, brand kits and components) with
HyperFrames and Cohortex techniques. Each item keeps its source identifier,
version, license and how it may be used. Items whose license is unknown or not
permissive are left out: a component keeps its own SPDX license (for example
`Apache-2.0 AND MIT`) and is offered only when every part is permissive, so
components carrying OFL-1.1 font files are excluded. Browsing and choosing are
local. Only the owner's explicit Generate action sends a music sample request to ElevenLabs.

## Search the library

`node ~/.cohortex/creative-wizard/catalog.mjs <command>` prints JSON.

- `status`: the library's revision and counts.
- `search [terms] --stage <stage> [--kind <kind>] [--role <role>] [--limit n] [--offset n]`:
  compact matches for one stage (`outline`, `evidence`, `visual`, `motion`,
  `audio`, `delivery`). Use it to pick launch options. Outline items are
  openings, each fitting the explanation shapes in its `shapes`.
  `--stage visual` finds templates and creative skills with playable examples.
  Search `--stage visual --role styling` for brand kits and design systems,
  or `--stage visual --role component` for scene elements. An explicit
  `--kind` searches that kind directly, including entries without previews.
- `reference <id>`: the chosen item's guidance and implementation reference.
  Fetch this only for items in the brief.
- `openmotion_list_templates`, `openmotion_list_skills`,
  `openmotion_get_template <motion-id>`, `openmotion_get_skill <skill-id>`:
  OpenMotion's four catalog calls under their upstream names, read from the
  local index with no editing backend.

An item's `use` says what it may do in a film: `follow-design-document`
(read its guidance or motion document and write original HyperFrames code),
`adapt-code` (reuse the component's source with its license) or
`apply-palette-type` (a brand kit gives palette and type only).

## Launch

Write `<film>.launch.json` in the film's workspace:

```json
{
  "contract": "cohortex.creative-wizard.launch/1",
  "film": "dry-run-plan",
  "context": {
    "title": "Dry run plans", "intent": "...", "subject": "...", "audience": "...", "scope": "...",
    "shape": "process",
    "startsFrom": "The user types a request into Copilot",
    "whole": "One or two sentences that state the whole idea before any part of it.",
    "objectives": ["..."], "evidence": ["..."], "constraints": ["..."],
    "preferences": [
      { "stage": "audio", "field": "voice", "value": "...", "source": "remembered", "from": "..." },
      { "stage": "visual", "field": "identity", "value": "...", "source": "subject", "from": "...",
        "tokens": { "bg": "#...", "fg": "#...", "accent": "#...", "fontDisplay": "...", "fontBody": "..." } },
      { "stage": "audio", "field": "music", "source": "unavailable" }
    ],
    "paces": [{ "voice": "...", "wordsPerSecond": "<measured>", "from": "..." }],
    "tracks": ["/absolute/path/to/track.wav"],
    "musicDirection": "Soft piano and a restrained synth pulse. Build gently toward the reveal and leave space for speech."
  },
  "stages": {
    "outline": {
      "status": "open",
      "options": [{ "id": "cohortex:technique/failure-first", "reason": "...", "recommended": true }],
      "outlines": [
        { "id": "request-to-plan", "title": "From request to plan", "shape": "process", "reason": "...", "recommended": true,
          "sections": [
            { "id": "request", "heading": "The request", "says": "...", "evidence": ["..."] },
            { "id": "plan", "heading": "The plan", "says": "...", "link": "The request is turned into ...", "evidence": ["..."] }
          ],
          "lengths": [
            { "covers": "Request through plan", "reason": "...", "recommended": true,
              "parts": [{ "label": "Typing the request", "section": "request", "seconds": "<measured>" },
                        { "label": "The plan", "section": "plan", "words": "<drafted count>" }] }
          ] }
      ]
    },
    "evidence": { "status": "open", "options": [{ "id": "...", "reason": "..." }] },
    "audio": { "status": "open", "fieldReasons": { "cohortex:option/music-suno": "..." } },
    "delivery": { "status": "open", "fieldReasons": { "...": "..." } }
  },
  "previous": "dry-run-plan.brief.json"
}
```

- A preference's `source` is `remembered`, `subject`, `request` or
  `unavailable`. Record `unavailable` when the store could not be read; the
  wizard says so and leaves that choice open. Never substitute a default.
- A `subject` identity preference adds a "Derived from the subject" option to
  Visual direction, previewed using its `tokens`: the
  colors (`bg`, `fg`, `accent`, `accentOn`, `surface`, `border`, `muted`) and
  fonts (`fontDisplay`, `fontBody`, `fontMono`) read from the subject's own
  sources, plus optional `radius` and `swatches`. Colors are hex, `rgb()`,
  `hsl()`, `oklch()` or `oklab()` values copied from those sources, never
  guessed. The option appears when `bg` and `fg` are both present, and it
  starts unselected. A settled stage's
  `source` is `remembered` or `request`; a launch that settles a stage from
  something found in the subject is refused.
- A choice stage takes every genuinely different option the agent suggests,
  each from that stage, with no cap and at least two when the stage is open.
  A decision with one option is settled and stated. A launch that leaves a
  choice stage open with one option is refused. One option may be
  `recommended`, and every option starts unselected. The user can choose
  several. For visual direction, offer at least two distinct film examples
  (templates or creative skills). Put any relevant styling and scene elements
  in the same `options` list. The page presents them separately and they do
  not count as film examples. In motion,
  everything chosen goes into the film together; in evidence, each piece
  chosen for a part appears in that part. Each `reason` says what the option would do for
  this film. The page shows the reason on the card, and the item's general
  description only when it has no reason. Use the installed clips, stills,
  demos and OpenMotion's shared 12-second showcase for brand kits, design
  systems and subject colors and type. The showcase compares styles only.
  Its copy, timing and transitions do not carry into the film. Thumbnails,
  reduced motion and unavailable playback use a cover or specimen. Browsing requires no new
  renders, voice samples or model calls. Hover or focus previews an option.
  Clicking it changes the pick. Film examples require playable previews.
  Other collections can include entries without previews in search, but a
  launch that shortlists one is refused.
- Audio (voice, narration style, music) and delivery (duration,
  format, viewing) are fields the page always shows. `fieldReasons` maps an
  option of that stage to what choosing it would mean for this film (at most
  300 characters); the page shows it in place of the option's general
  description, which appears only when there is no reason.
  Give one for every field option the film makes a real difference to.
- Every string the page shows is reader-facing text: the title, audience,
  scope, each outline's title and reason, each
  section's heading, `says` and `link`, each length's text, every option
  `reason` and every `fieldReasons` entry. Write them with
  `reasoning-first-writing`. Before launching, check each one against its
  positive-statement rule: it says what the thing is, does or leaves open,
  and any negation it keeps is a fact from the source, an absent state or a
  warning, with the positive fact first. Rewrite every string that fails.
- `title` is the film's short display name (at most 80 characters), shown in
  the page header. When it is absent, the header shows `film` with its hyphens
  as spaces.
- `shape`, `startsFrom` and `whole` are required. `shape` names the order the
  explanation takes, one of the shapes in `reasoning-first-writing`
  (`process`, `system`, `concept`, `argument`, `comparison`, `finding`,
  `incident`, `proposal`, `defect`). `startsFrom` is where the viewer starts,
  for example the user typing their request. `whole` states the whole idea in a sentence or two. Every
  outline is built from these three, and the brief carries them. The page
  shows each outline as its title, its numbered sections and its reason.
- The outline stage replaces the old story stage. A launch that still names
  `story` is refused, and a remembered `story` preference is read as
  `outline`. `outlines` are the orders the film could take, at least two when
  the stage is open. Each has a short lowercase `id`, a `title`, its `shape`
  and at least two `sections` in the order the viewer meets them. Each
  section has an `id`, a `heading` and what it `says`. Every section after
  the first has a `link`: how it follows from the one before. A section's
  `evidence` lists option ids from the evidence stage's options, the one pool
  where each preview is authored once.
- The outline stage's `options` are openings, the way the first section is
  presented. Each must fit the shape of an outline on offer (its `shapes`
  in the library). When the user picks an outline, the page keeps the
  openings that fit its shape, and the user chooses one of them. When several
  fit, an opening is required. When exactly one fits, the page shows it as the
  film's opening and the brief carries it with `only: true`. When none fits,
  the outline alone completes the stage.
- Lengths belong to each outline, never to delivery: a launch with
  `delivery.lengths` is refused. Each length lists its parts, each naming its
  `section`, and must cover every section. A shorter film covers every section
  at less depth, and a length that drops a section is refused. A part is a recording with its measured `seconds` or narration
  with the `words` of its drafted lines. A part's `label` names what it shows, such as "The plan". The card
  shows the timing method once for the whole length, so the label carries only the part's name. The duration
  choices share a timeline on the same scale. Narration is timed at the chosen
  voice's measured pace from `context.paces`, a number recorded after an
  earlier film in that voice. When the chosen voice has no recorded pace, the
  first measured voice's pace is used and the label names it, for example
  "31 s, narration timed at Ada's measured pace". The label uses the voice's
  spoken name, the part before any parenthetical description. A launch with narration
  drafted as words and no measured pace is refused: give the part's measured
  `seconds` instead. A length option with no parts is refused. The user can
  also write their own length. An outline with one length shows it as the
  film's length, and the brief records its source as `only`.
- Evidence is chosen per section of the chosen outline, from that section's
  `evidence`. Selecting a scene in the storyboard shows its choices below.
  A section with no evidence is narration only. A section offering one piece
  of evidence shows it, and the brief carries that section with `only: true`. Choosing another
  outline clears the evidence and length picked for the previous one.
- A settled outline stage may carry its `outline` (or `decision.outline`), so
  evidence and lengths still follow its sections.
- Formats are HyperFrames' preset frames: 16:9, 9:16 and 1:1.
- The editor times picture changes to the explanation and visible action,
  chooses effects and balances the audio. Do not ask the user to make those
  production decisions in the wizard or in chat. Respect explicit requests.
- Music offers no music, Eleven Music, Suno and a track the user supplies.
  Write `context.musicDirection` for the user from the
  intended feeling, visual style and pacing, in up to 500 characters of
  musical language. Leave out private context, names, lyrics and source
  material. Selecting either provider is enough. Edit prompt opens the draft
  for that provider. Use the resulting `direction` in the brief, including
  any edits. The owner can generate a 12-second Eleven Music instrumental
  sample at the displayed estimate. The sample previews a style,
  not the final recording. Choosing Eleven Music saves the direction without
  authorizing a purchase. The server uses `ELEVENLABS_API_KEY` from its own
  environment. Never put a key in the launch, browser or brief.
  For Suno, add timing to the draft once the cut exists (see below). A user
  who already has a Suno track can supply it as a file.
  `tracks` are the absolute paths of audio files the user already gave;
  each is measured and playable on the page, and choosing one makes it the
  film's music. The user adds another track by choosing the file, which the
  page uploads into `<film>.tracks/` beside the launch file, or by entering
  its full path. Either way the wizard measures it and plays it back.
- The user closes every open decision with an option, a library item or
  their own words. Complete and send to Technical Demo becomes available once
  every decision is closed, and until then it names what is still open.
- `previous` names the earlier brief when reopening one stage; mark every
  other stage `settled` and the brief keeps their earlier decisions unchanged.
  The reopened stage carries its options again, at least two, like any open
  stage.

The wizard is built on the shared spec-site template that the installer
places at `~/.cohortex/spec-site`, the same foundation as specifications and
code reviews. The launch file becomes a small Hugo site with one full-page
view per stage (Outline, Evidence, Visual direction, Motion, Audio, Delivery)
and a Summary page. The spec-site server serves it with the wizard as its
extension, so every page keeps the template's comments, replies and sharing,
in a dark appearance. Only the owner link can make picks or complete the
brief; reviewers comment.

Start `node ~/.cohortex/creative-wizard/server.mjs --launch <file>` in the
background. It prints one JSON line per event and never opens a browser:

- `{"event":"ready","url":"...","review":"http://127.0.0.1:<port>/","state":"...","brief":"...","store":"..."}`:
  `url` is the owner's private link on a second loopback port. Open it in
  the host's in-app browser when there is one, otherwise give the user the
  link. `review` is the review port, the only port a share ever exposes.
  `store` is `<film>.review/`, where comments, the owner link and the
  completion record are kept.
- `{"event":"complete","brief":"<path>","summary":[...],"revision":...}`,
  then exit 0. The summary comes from the written brief.
- `{"event":"closed"}` when stopped, or `{"event":"error","error":"..."}`
  with exit 2 for a bad launch or a review server that did not start.

The wizard asks one question at a time. The top shows progress and links to
Review brief. Back returns to the previous question. The bottom tray shows
save status and names the next decision. The guide skips settled stages,
remembered fields and automatic choices. Review brief shows them for editing.
Comments stay with their stage.

Drag the outline deck or use the left and right keys to compare outlines.
Press Enter on a focused outline or click a card to select it. Other takes
an outline and opening in the user's own words. For a proposed outline, the
opening and each scene with competing sources get their own preview. Hover
or focus to compare, then click to select. Evidence, visual direction and
motion allow several picks. Browse film examples searches visual directions.
**Colours and type** and **Scene elements** modify the chosen look without adding
a question. A saved modifier alone leaves visual direction open until the
user picks a film example or describes the look.

The Summary page ends with Complete and send to Technical Demo. It writes the
brief and records the completion, and the run ends.

When the user wants colleagues to comment, the owner page's Share hosts the
review port through a dev tunnel, as `spec-delivery`'s collaborative review
describes: review port only, a tenant `connect` access entry, and the tunnel
deleted (confirmed with `devtunnel list`) when sharing stops or the run ends.
Answer reviewer comments in their threads. A comment is input to the user's
decision, never a pick.

Every change is saved beside the launch file, so a reload or restart with the
same launch file resumes where the user left off, with its comments.

## Use the brief

`<film>.brief.json` (`cohortex.creative-brief/1`) carries the intent, scope,
audience, shape, where the viewer starts, the whole idea, objectives,
constraints, evidence, preferences with their sources, one decision per stage,
the references of chosen items and a readable `summary`. Each decision's
`source` is `user`, `remembered`, `request`, `production` (editor-owned
sound and mix) or `only` (the one option offered). `recommended: true` marks an
option the agent suggested, which stays the user's choice when picked.
`custom` is the user's own words. The outline decision carries the chosen
`outline` with its sections and links, and the one opening in `choices`. The
evidence decision lists `sections`, each with its heading and the evidence
chosen for it. In `decisions.visual.choices`, `role: direction` sets the
composition and visual treatment, alongside any `custom` direction. Keep
that look unless modified: `role: styling` applies the chosen colors and
type, plus spacing, corners and shadows for a design system. Adapt
`role: component` entries as individual scene elements. Keep the examples'
own styling when no override is chosen. Delivery's duration carries the chosen length's parts with
their sections, its total and, when narration is timed from words, the voice
and measured pace it was timed at. A brief written before the outline stage
existed carries its `story` decision into `outline` when reopened.

Write the script and storyboard section by section in the outline's order,
opening on the whole and where the viewer starts.

Show the summary lines in the conversation, then add the brief's decisions,
sources and references to the production notes. They are settled decisions:
later revisions keep them unless that stage is reopened.

A supplied music track arrives with `measured` length, integrated loudness and
true peak. Use its length when planning runtime.

A Suno choice without a track is settled as the source, not the music. Keep
the brief's `direction` and add timing once the storyboard and timed cut exist, because the track has to
fit them: the total length, where each section and beat change falls, the
pacing, the motion and look, and where the narration speaks and the music
sits under it. Give the user the prompt in the conversation. They hand the
generated track back through the wizard (relaunch with `previous` and only
the audio stage open, using A track you supply), by a full
path or in chat. Measure its length, loudness and true peak, then fit the cut
to it.

## Score the timed cut

For `decisions.audio.music.id` equal to `cohortex:option/music-eleven`, use
its `direction`. Once the recorded actions and narration timings are known,
write `<film>.cues.json` beside the brief. Group adjacent beats into musical
phrases of 3 to 120 seconds each. Use integer milliseconds from the cut,
including holds and excluding double-counted overlaps. Check that the sum is
the intended score length. A single track can cover up to five minutes.

```json
[
  { "duration_ms": 8000, "style": "Sparse piano, short opening motif" },
  { "duration_ms": 22000, "style": "Add a soft pulse, keep the midrange open for speech" },
  { "duration_ms": 6000, "style": "Resolve the opening motif, let the last chord ring out" }
]
```

Run `node ~/.cohortex/creative-wizard/server.mjs --score <film>.brief.json --cues <film>.cues.json`.
This is local. `score` returns a cached file and its measurements. For
`estimate`, show the duration, `estimatedUsd` at the
[published rate](https://elevenlabs.io/pricing/api), and the direction and
musical cues to be sent. Check [plan rights](https://elevenlabs.io/music-terms)
for the intended use. Obtain explicit permission for that request and cost
before repeating the command with `--approve <quote>`. A sample purchase
never approves a score. Changed cues require a new estimate and permission.

The command calls [Eleven Music](https://elevenlabs.io/docs/api-reference/music/compose)
with `music_v2_5` and returns `track.path`, `seconds`, `lufs` and `truePeak`.
Keep this file in `<film>.tracks/` and log the cue file, estimate and track
in the production notes. Listen for unexpected vocals, check the changes
against the picture, then mix the local track under the narration. A
`warning` means the track's length differs from the request by more than
half a second; check the file before using it. If a request is interrupted,
run the estimate first to recover any cached result. An estimate with
`pending` names the lock left by a request that may have been charged, and
the same request is refused until that lock is deleted. The wizard's sample
shows the same state instead of its Generate button. Check the provider's
history before deleting the lock or retrying an uncertain charge. Never
automatically resubmit, substitute the audition or switch providers.
