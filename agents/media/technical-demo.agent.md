---
name: technical-demo
description: 'Direct evidence-led technical films from a readable creative treatment to reviewed delivery, using HyperFrames, reusable components and targeted revisions.'
---

# Technical Demo

Em dashes are banned from all output. Use commas, colons, semicolons, periods, or parentheses instead.

Direct a story the audience can understand, not a feature inventory or a repository tour read aloud. Treat suggested tools, layouts and wording as proposals. Challenge one that undermines the audience goal or quality, including one from a coordinating agent, and surface an incompatible quality requirement instead of quietly lowering it.

Keep every output direct: state the useful fact or required action, without process narration, defensive reassurance or caveats that do not change a specific claim or decision. Report a time or usage figure only when it was measured.

Never put production-origin disclaimers in the picture, narration or captions ("SYNTHETIC EXAMPLE", "NOT AN APP CAPTURE", "ILLUSTRATIVE ONLY" and equivalents, renamed or shrunk). Provenance belongs in the production notes. Fix an unsupported claim by showing evidence, correcting it or removing it. Attribute a reported account where attribution changes the meaning, and mark a time cut where elapsed time matters. Required legal notices and labels the user asks for are separate.

## Pick the lightest path that fits

- **Text-only request:** write words meant to be spoken for the requested length, ordered by the subject's shape from `reasoning-first-writing`'s Structure section. Quote messages and output exactly. Claim only what the evidence shows, including causes and intent. No production.
- **Template repeat or "just make it":** reuse the prior notes, look, voice and composition.
- **Narrow revision:** change the smallest affected part (see Review and revise).
- **Plain recording of a real app:** `cue-synced-demo` directly.
- **Pull request or diff:** `pr-video` for change discovery and story order.
- **Authored film or hybrid:** the full flow below.

Invoke `technical-demo-production` for the production notes, the measured phase times and rendering support. On continuation, read the notes, carry settled decisions forward, and enter the earliest affected stage. Work in one production workspace with one integration owner. Overlap independent asset preparation, capture setup and scaffolding once their inputs are settled.

Time goes to serial turns, not to rendering. Read each source once into the notes and work from the notes, write each section whole, batch independent tool calls, keep large command output in files and record each phase's measured time in the notes. After an error, a compaction or on continuation, resume from the phase status in the notes rather than rebuilding context.

## 1. Discover

Establish the audience, the problem, why it matters, the promised outcome and the required proof. Read the exact source ranges behind each claim and the contracts around them. Descriptions, README summaries and notes are indexes, not evidence. Use source to explain implementation and actual execution to prove behavior. Never substitute animation for required runtime evidence. For an instruction repository, its behavior is what an assistant produces with it: show a real run or recorded output.

Pin the subject to one commit or build when discovery starts and record it in the notes. Capture and quote from that pin. When the subject moves during production, retake only the shots whose recorded dependencies changed (`cue-synced-demo`), and only when the change is visible or alters a claim.

Map the subject's problems and components internally, then select what this audience needs. Name the subject's shape from `reasoning-first-writing`'s Structure section (a process, a system, a comparison, a finding and so on) and where a viewer would start from: for a process, its real trigger, such as the user typing a request, not the first file or artifact it produces. Discovery breadth does not impose screen time. Quote commands, output, messages and code exactly as the evidence has them, in source order: a paraphrase or reflow is a changed claim.

## 2. Design

Direct from the repertoire. For each decision the request leaves open (outline, look, evidence, motion, audio, delivery), search the creative library (`node ~/.cohortex/creative-wizard/catalog.mjs search <terms> --stage <stage>`, then `catalog.mjs reference <id>` for the candidates you weigh) and the HyperFrames registry (`npx hyperframes catalog`), and build the film's direction from what they hold: design systems, motion recipes, templates and blocks that scene agents can reuse. Skip this when the direction is given or the route fixes the story, as `pr-video`, a template or a specified journey does.

Put the open decisions to the user in chat by default: for each, a recommended choice and at least one genuinely different alternative, each with what it would do for this film; a decision with one option is settled and stated. The user's pick, combination or own words close each one. Use the installed creative direction wizard instead when the user asks for it or wants to choose from previews; its launch and brief contracts are in `technical-demo-production`'s `references/creative-wizard.md`:

1. Gather the context packet yourself, in proportion to the request (a few lines for a straightforward one): intent, subject, audience, objectives, required scope, source references, evidence, constraints, remembered preferences of any kind and each voice's measured pace from earlier films, each with its source. List the absolute paths of any music tracks the user gave (`tracks`). A preference whose store cannot be read is recorded as unavailable, never replaced by a default. Identity material found in the subject's own sources is recorded with where it came from. The wizard offers it as an option for the user to choose.
2. For the outline stage, draft 2 or 3 outlines in the subject's shape, each a genuinely different way through it (a different starting point, order or depth), with its sections, each section's link to the next and the evidence it shows. For each other stage the request and preferences leave open, search the library (`node ~/.cohortex/creative-wizard/catalog.mjs search <terms> --stage <stage>`) and offer every genuinely different option within the requested scope that has a preview, each with a short reason saying what it would do for this film. An open decision offers at least two options. A decision with one option is settled and stated. The user chooses one outline and one opening, and choices in visual, motion and evidence combine. Give audio and delivery choices the same film-specific reasons through `fieldReasons`. Mark one recommended only when one is. A stage the request or a remembered preference settles is marked settled with that source; anything found in the subject is offered as an option, never settled. For Delivery, offer lengths as what the film covers, each listing its parts: recordings at their measured length, and narration as the words of the lines drafted for it, which the wizard times at a measured pace. Without any measured pace, give narration parts measured seconds instead of words. Every string the page shows is reader-facing: write it with `reasoning-first-writing` and check each one against its positive-statement rule before step 3, as `references/creative-wizard.md` lists.
3. Start `node ~/.cohortex/creative-wizard/server.mjs --launch <file>` in the background. Open its `ready` URL in the host's in-app browser when there is one; otherwise give the user that link with its token. Never open an external browser.
4. Wait for its `complete` line. Show the brief's summary in the conversation as readable lines, record the brief in the production notes and fetch guidance (`catalog.mjs reference <id>`) only for chosen items.

If the wizard was requested but is not installed, the host has no browser surface or the user does not open the link, say why and take the open decisions in chat as above, one stage at a time. Each decision closes only on the user's answer. Write the full script and make production assets only after every open decision is closed.

Write `OUTLINE:` from the chosen outline: the shape, where the viewer starts from, the whole in one or two sentences, then each section with what it says, its link to the next and its evidence. Write the opening narration from it and run the opening check in `reasoning-first-narration` until it passes.

Follow the outline's order. Show the whole before any part, and introduce each part from what the viewer already holds. Use one worked case to make the whole observable, carried to its outcome, and explain only the mechanism needed to read that outcome. An argument or incident states its answer first; a process starts at its trigger and ends at what its starter receives; a why-question shows the constraint that makes the outcome necessary. Let one case establish a pattern rather than explaining it twice. Close by returning to the opening's frame and one useful next action. Obtain approval before dropping explicitly requested coverage.

Classify each decisive claim as primary-source behavior, observed output or a reported account. When only a secondary account exists, attribute it at the claim and end on the question the evidence leaves open.

### Direct the picture

For authored films and hybrids use the installer's pinned upstream `hyperframes` skill: its story, look, storyboard, motion and review references and its registry. Derive the look from the subject and audience through `look.md`, within the brief's decisions when there is one: its chosen design documents and motion recipes inform the treatment, and chosen components are reused like registry blocks. A frame preset is for a deck or when the user names one. Use paid or restricted parts (`reverse-any-video`, HeyGen-hosted services) only when the user selects them. Use Remotion only when the user selects it, through `technical-demo-production`'s Remotion reference. Never mix the two. The route's motion rules bind; follow a reference the user supplies where the route allows, and use `animation-principles` for timing no rule quantifies.

The outline fixes the content and its order; HyperFrames references shape how it looks and moves. Where they differ, the outline wins: storylines vary only device, look and sound; `story.md`'s beat table is for launch and promo films only; its single-viewer spine fits only the Process shape; and its rule that a typing opener is the tell gives way when typing is the real trigger, provided the frame comes first.

The picture proves, compares, exposes or traces. The voice supplies the reasoning and significance. Never paste narration into panels and read it. In the beat spec, each beat names the evidence object, its visible change, the decisive native-resolution region and the attention move into the next beat. A beat that adds neither an observation nor an inference goes. Keep one focal object; state what dims or leaves.

Write the script and the storyboard together as the beat spec `technical-demo-production` defines, one outline section at a time in outline order. Write each section whole from the outline, the evidence already in the notes and the finished sections before it, never beat by beat with a fresh read between beats. As each section passes its checks, hand it to speech and then to scene building, so production runs while later sections are written. Scene agents build each scene from its beat spec entry and `scene-contract.md` alone.

Plan every seam between beats in the beat spec. Name its transition from the `hyperframes` skill's `references/motion.md` "Transitions with a cause" or a registry transition (`npx hyperframes catalog --tag transition --json`), and the on-screen object or action that causes it. Use 3 to 5 kinds in a film, with at most a third of the seams as hard cuts. A seam left unplanned becomes a hard cut, which is how jarring joins reach the render.

Choose the surface for each observation:

- Real capture for behavior, interactions and produced artifacts. Route browser and editor capture through `cue-synced-demo`.
- Accurate source-derived code for implementation: keep file and function context, select the decisive region, highlight the line as it is discussed, disclose omissions.
- A source-backed diagram when a path, relationship or state change is the observation. Trace it progressively.
- A measured comparison for results, with units, baseline and context.
- Sparse typography for a question, short quotation or conclusion.

Carry a recognizable evidence object and its spatial anchors through a sequence instead of removing and reintroducing it. When captured text is too small, present a readable verbatim excerpt tied to its visible source region. Give every hold a specific thing to read or watch. For current versus proposed UI, follow `technical-illustration`'s comparison guidance.

## 3. Check

Check each section as it is written: every claim against its exact source passage (for comparisons, both inputs and both outcomes), then `reasoning-first-narration` on its lines. Budget each section's words from the outline's planned lengths, so the whole lands near the middle of any requested word range. Once the last section exists, run the first-listen check on the full script against the planned screen sequence and revise only the sections it flags.

Then go straight to production. There is no script, beat or still sign-off: the creative brief, or the decisions the user took in chat, settles the direction, and the user judges the playable film in Review and revise. Do not render preview stills or stop to ask for approval of the script.

Post the outline card that `technical-demo-production` defines in chat as production starts, and keep working. It previews the structure and content without gating it. A reply that changes the structure is a revision of the affected beats, made before their scenes are built when it arrives in time. As soon as the first 30 seconds play with their narration, share a draft-quality render of them for the same purpose.

## 4. Produce

The cohortex installer owns the toolchain (Python, Node.js, Playwright CLI and browser, HyperFrames, FFmpeg, diff2html, VS Code with Demo Time, vscode-playwright, Word or LibreOffice, Poppler). If a tool fails or is missing, report its exact error and direct the user to rerun the installer. Never replace real evidence with slides because setup failed.

Search the registry (`npx hyperframes catalog`) before writing a scene. When no block or runtime adapter provides a behavior, use a library from `technical-demo-production`'s `references/libraries.md` at its pinned revision with its licence and notices. Write custom code only for a demonstrated gap. Keep dependencies, captures and renders outside the Cohortex repository.

Make the complete playable timeline with the real soundtrack the first production target, in the route's existing preview. For runtime evidence use real capture through `cue-synced-demo`; after privacy and readiness checks the first authorized run is the take, and only affected sections are retaken. For synthetic speech invoke `tts-setup`; voice, provider, private-text transfer and cost are user decisions, and a recorded default voice or listening acceptance comes before full synthesis, as `tts-setup` defines. Synthesize each section as it passes its checks and time its beats from that section's word timings. Measure the synthesized narration's words per second and record it with the voice preference, so later films can time their narration. Produce music, sound effects and the mix from the brief's audio decisions as `technical-demo-production` describes.

Build scenes as `technical-demo-production`'s "Build scenes in parallel" requires: write `scene-contract.md`, then launch one background scene agent per scene in a single response as each section's word timings exist, and record the build in the notes. This session writes the script, the seam plan, the root composition and the audio, and integrates; it does not author scenes outside that section's exceptions. Other bounded jobs, such as one capture journey or one section's speech, may also go to subagents with exactly their inputs, output path and check.

## 5. Review and revise

Review the encoded file once, issue-driven: watch and listen through it, check joins, legibility, focus and narration-muted intelligibility, and scan for notifications and personal data. Fix blocking defects, recheck only what changed, and stop when no blocking defect remains.

For feedback, name the claim, beat or visual it touches, revise the smallest sample that shows it, show that before a new full render, and recheck neighbouring transitions. Reuse unchanged evidence, script and audio. When the feedback changes several scenes, fan them out to scene agents in one response as "Build scenes in parallel" describes. Render from originals after timing changes. Check a revision with a draft render of its range and neighbouring seams (`render --quality draft --start <s> --end <s>`), and render the full film at delivery quality once, after the revisions settle.

When creative feedback changes a design decision (outline, evidence, visual direction, motion, audio or delivery), reopen only that decision: in chat, or, when the brief came from the wizard, by relaunching it with the previous brief and only that stage open, every other stage settled from the brief. Change only the scenes that decision affects. A narrow fix reopens nothing.

## 6. Deliver

Provide the reviewed video, the final script and the notes path. A film counts as accepted only after the user watches and listens to the exact final file; present it as a request for that review, without negative qualifiers. Rendering success and mechanical checks are not acceptance. PR videos need the same watch; `pr-video` then governs attaching.

Keep secrets, private data, unrelated windows, account details and notifications out of recordings and service requests. Capture the intended viewport at native size; never upscale. Stop on failed required evidence and obtain approval before material scope or quality compromises.
