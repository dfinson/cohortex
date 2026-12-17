---
name: technical-demo-production
description: 'Production support for the Technical Demo agent: production notes, HyperFrames component and library reuse, dependency-aware overlap, render ownership and encoded-output verification. Use when realizing or revising a demo, not as another creative director.'
---

# Technical Demo Production

The director owns the story, treatment, user decisions and delivery. This skill supplies execution support, not another workflow or review owner. Use the upstream tools directly, with task-specific commands or ad hoc production code in the authorized external workspace. Read [the Remotion route](references/remotion.md) only when the user explicitly selects Remotion.

## Keep production notes

Keep one short production note beside the shot list, not a competing brief or tracker: the creative brief's decisions with their sources and references when the [creative direction wizard](references/creative-wizard.md) ran, the accepted decisions and the user's own words for each, source locators and revisions, selected voice and settings, libraries with their versions and licenses, measured asset durations, working commands, and the final artifact path. Retrieve it at continuation instead of rediscovering. Reopen a decision only when its inputs change or evidence disproves it, and resume at the affected stage. Accepted decisions survive later edits.

The notes are also the production's resumable state: each phase's status, the current version of each artifact, job and process IDs, and each section's audio and word-timing files. Keep large command output in files beside them and quote only the lines that matter. Make each step safe to repeat from its recorded inputs, so an error, a compaction or a new session resumes at the first unfinished step instead of restarting.

## Spend time where it is measured to go

One 158 second film took 6 h 23 min from the brief to the MP4. Rendering was 11 minutes of that. The rest was serial turns: 819 tool calls at about 10.3 s each, 135 context compactions totalling 116.6 min, 31 min writing the script beat by beat, 103 min capturing and recapturing a subject that moved under the capture, 100 min building scenes one at a time and 122 min idle after a model error. The fixes follow that time. Pin the subject and record each shot's dependencies, so only changed shots are recaptured. Write the beat spec section by section and hand each section to speech and scene building as it passes, so the script no longer holds up everything after it. Build scenes in parallel against one shared scene contract. Keep resumable state and large output in files, so an error or compaction resumes instead of restarting. Render the full film once. Record each phase's measured time in the notes so the next film can compare.

The next three cuts took 39, 56 and 47 min at about 20 s per model turn, with tool time under a third of the wall time. Serial turns were still the cost, and none of those cuts built a scene in parallel: the main session wrote every scene itself, one file after another. Building scenes is therefore a required fan-out step with its own record (see Build scenes in parallel), not a suggestion.

## Write the beat spec

The script and storyboard are one file, written one outline section at a time in outline order, each section whole. Each beat gives:

- id, start and length in seconds, the length taken from its section's word timings once that speech exists
- the outline section it belongs to and, for a section's first beat, the spoken link from the previous section
- the exact narration lines
- the evidence object, its source locator at the pinned revision and its visible change
- the decisive region at native resolution, the focal object and what dims or leaves
- the seam out: transition kind, the on-screen cause and the overlap in seconds

A scene is built from its entry and the scene contract alone, so a scene agent builds it without the conversation.

## Post the outline card

As production starts, post a short card in chat: the chosen outline's title and its sections in order, each with its heading and what it says, the opening line, one line per beat under its section (time, what is shown, the seam into the next) and the planned length. It previews the structure and does not wait for a reply.

## Compose before coding

On the HyperFrames route, take the look from the director's `look.md` and the brief's chosen items (`catalog.mjs reference <id>` for each), search the registry (`npx hyperframes catalog`) before writing a scene, then follow the `hyperframes` skill's composition contract. When no registry block or runtime adapter provides the behavior, read [the library reference](references/libraries.md) and use a listed library at its pinned revision, with its license and notices, in the production workspace. Write a new block only when the approved visual behavior is still missing, and check every library shot with that reference's frame-equality check before accepting it.

A simulated terminal or chat is illustration, not proof of execution.

## Build scenes in parallel

Every scene is built by its own background scene agent. The main session writes the contract, the root composition, the seams and the audio, and does not author scene files. Take these steps in order; a step does not start until the one before it exists. The contract's shared headings are written once; the Scenes entries, root hosts and launch repeat for each section as its word timings exist, so earlier sections build while later ones are still being written.

1. **Write `scene-contract.md`** in the production workspace before any scene file exists. It holds, under these headings:
   - Canvas: width, height, fps.
   - Fonts: each family, its file path and the weights in use.
   - Colors: named tokens with values, from `look.md`.
   - Safe areas: margins in pixels and where captions sit.
   - Motion: eases and durations from the brief's motion decisions.
   - Cue IDs: the convention, for example `<beat-id>-<event>`, and the cues the root composition reads.
   - Blocks: the registry blocks, components and libraries in use, with their paths.
   - Files: `compositions/<beat-id>.html`, the composition ID convention and the asset paths a scene may use.
   - Scenes: each scene's composition ID, file path, root-timeline start and duration, added for a section once its word timings exist.
   - Scene check: the commands a scene agent runs before it returns, and what passes. Use `npx hyperframes lint compositions/<beat-id>.html --json` with no errors, then `npx hyperframes snapshot --at <times> --no-end` at its visible changes, with each frame read against its beat entry. `--at` takes root-timeline times (the scene's start plus the scene time) and cannot be combined with `--composition`, so give each scene its start time.

   As soon as a section's word timings exist, add its Scenes entries and a host for each of its scenes to the root composition (its composition ID, `data-composition-src`, start and duration), before launching that section's agents and even though the scene files do not exist yet. A snapshot of the root timeline only shows a scene that the root includes, so a scene check run before this step passes without seeing its scene.
2. **Launch the scene agents in one response.** As soon as a section's word timings exist, launch one background agent per scene in that section, all of them in a single response (Copilot: one `task` call per scene with `mode: "background"`, or the host's equivalent). When every section already has timings, launch every scene at once. Brief each agent with: its beat entry copied verbatim, the path of `scene-contract.md`, its output path, the scene check, and the instruction to change no other file. It reads the `hyperframes` skill and the contract, builds its scene, runs the scene check, fixes its own failures, and returns the check output, its file path and the root-timeline time at which each of its cue IDs becomes visible. The main session places clicks and sound effects at those reported times, not at the beat entry's planned times.
3. **Integrate while they run.** Build the seams and audio for the scenes in flight; do not wait idle and do not write a scene. When a scene agent returns failing, send its failure back to that agent or launch a new agent for that scene. Edit a scene file in the main session only to fix an integration defect of a few lines (host timing, an ID, a path) that the seam needs.
4. **Record the build** in the production notes before the build counts as done: the wall-clock start and end of the build, each scene with its agent ID and its check result, and the number of scene files the main session authored, which is 0 unless an exception below applied.

Build a scene in the main session only when the film has a single scene, when a revision changes a single scene, or when the host has no background subagents. Record which exception applied; for a host without background subagents, name the subagent capability it lacks.

A revision that changes several scenes fans out the same way: one agent per affected scene, all launched in one response, each briefed with the revised beat entry, the unchanged contract and the defect to fix. Unchanged scenes are not rebuilt.

## Build the seams

Build each seam the beat spec plans, choosing the kind from the `hyperframes` skill's `references/motion.md` "Transitions with a cause" or a registry transition rather than redefining it here. On the HyperFrames route, these rules held in practice:

- Extend only the outgoing scene host by the overlap. The incoming scene and every audio start keep their times, so narration sync does not move.
- Put the incoming scene on top, except where the outgoing object is carried across into it.
- Tween children of the scene, never the `.clip` host, with `immediateRender: false` on tweens that start later.
- Put every initial hidden state in CSS. A `fromTo` with `immediateRender: false` shows the element's CSS state until its tween starts: one scene showed its full end layout for its opening frames because of this.
- Give a camera move at least 6 frames. Shorter moves read as a jump.
- A dip to black followed by a cut counts as a hard cut toward the one third limit.

Check the joins with `npx hyperframes snapshot --review`, whose `review-seam-NN.jpg` strips show five frames around every cut, and fix what reads as a jump. A scene-change score gives a number for the same question: `ffmpeg -i <film> -an -vf "scale=640:-2,select='gte(scene,0)',metadata=print:key=lavfi.scene_score:file=<scores>.txt" -f null -`, then read the peak score within 0.7 s of each seam. Planning the seams took one film's worst seam peak from 0.261 to 0.155, and its seams with a frame over 0.1 from 6 of 9 to 2, both of them planned dips.

## Make the soundtrack

Own the timing of the edit. Show each action when the viewer needs to see it and hold the result long enough to read. Fit the music to those moments. Never ask the viewer to choose a cutting rule.

Follow the brief's audio decisions. A supplied track arrives measured for length and loudness. For Eleven Music, use [Score the timed cut](references/creative-wizard.md#score-the-timed-cut) once the real timings exist. For Suno without a track, write its prompt from the timed cut and take the track back as the wizard reference describes. Use `media-use` to ingest the chosen local file, add sound effects and mix it. Lower the music under speech, ease it back up in gaps and check the result against the narration. Keep the score across picture revisions when its cues still fit.

## Overlap only independent work

After treatment and inputs are settled, asset preparation, capture setup and composition scaffolding can overlap. Synthesize narration with an accepted voice one section at a time, as each section of the beat spec passes its checks, and time that section's beats from its word timings. A changed line re-synthesizes and re-times only its own section, and later sections shift by the measured difference. Start the preview server and render browser while the script is being written, so neither waits on the other.

Scenes are built by scene agents against `scene-contract.md` as Build scenes in parallel describes, starting as soon as their section's timings exist. When a scene fails its check, repair the smallest failing unit first: the line, then the block, then the scene, never the film. Final cue scheduling depends on measured audio and actual recorded events. Final rendering depends on the settled inputs and complete timeline.

Use separate output locations and browser sessions for independent operations. Avoid simultaneous writers to a composition or shared capture session. Budget CPU, memory and browser workers across the host. A synchronous tool need not block unrelated preparation, but parallelism does not waive the user's voice and cost decisions or justify more directors.

## Render and verify

Once the director's script and storyboard pass their checks, build one complete previewable composition containing the recorded media, authored scenes and actual soundtrack. Use HyperFrames preview or Studio for moving review before encoding. Selected native stills can support that review; they are not an approval step. Do not build an overlay-image export and per-frame FFmpeg compositing loop for ordinary footage, crops, highlights or transitions. Final media assembly, unchanged-audio muxing and the loudness master pass below remain valid FFmpeg uses.

Follow the `hyperframes` skill's `references/review.md`: run `npx hyperframes check --json` and resolve its craft warnings, review `snapshot --review` sheets, render with the HyperFrames CLI, then run `npx hyperframes audio <rendered file> --json` on the output and resolve what it reports. Measure the encoded file against `cue-synced-demo`'s target: -14 LUFS integrated within 1 LU, true peak at or below -1 dBTP. Only when it misses, master it as the `media-use` skill's `references/operations.md` "Publish loudness" describes and measure again. A HyperFrames render measured about -20.5 LUFS, so expect to master. A two-pass loudnorm aimed at -1 dBTP measured -0.8 dBTP after AAC encoding. Aiming at -1.5 dBTP measured -1.1.

Render in tiers. Check seams with the review strips, check a section with `npx hyperframes render --quality draft --start <s> --end <s>` and render the whole film at delivery quality once the sections hold. A full 158 second render took 4 min 24 s, of which frame capture was 3 min 18 s.

Leave `--workers` at its `auto` default and record the measured frame-capture time for this host in the notes. When a film will be rendered more than once, set `HF_SEGMENTED_CAPTURE=true` and pass `--resume`, so a failed or repeated render reuses the segments already finished and re-validated. Render on another host (`remote-container-jobs`) only when it is measured faster for this film and the user has allowed the composition and its media to leave the machine. Its HyperFrames version must match the local one, so the output matches what was previewed.

Render each cut to a new versioned filename, such as `demo-v3.mp4`. Never render over a file a player or another process may hold open: on Windows, an open player locks the file and the final rename fails after every frame is encoded. Stream progress live and never pipe render output through truncation, which hides a stall until the command exits. Treat 120 seconds without advancement as a starting stall threshold. Record failures instead of silently retrying an entire film.

Use the execution host's process ownership and cancellation facilities. Establish ownership before starting native work, and retain it if the rendering worker exits unexpectedly. Scope any termination to this production's actual processes, never executable names or unrelated sessions. Release owned processes on success, failure and interruption, and verify that native work and listening ports have stopped. A partial output is not a completed film.

Verify the encoded file's native dimensions, frame count, fps, duration and expected audio, then decode the entire output. For unchanged narration, compare the decoded audio rather than assuming a mux preserved it. The measured bundled FFmpeg lacked the default `wrapped_avframe` null-output encoder: explicitly selecting a supported encoder such as `libx264` allows a full decode check. These are checks of the actual production artifact, not a requirement to add a test suite.

Batch the native-resolution review frames and transition frames needed to answer specific visual questions. Contact-sheet thumbnails may help navigation but do not replace native-size inspection or moving review. Use the playable composition to review a moving section with its actual audio across the relevant capture/authored joins before the full render, not only isolated scene entrances. Keep this within the director's existing review, not another gate. Check that the focal evidence remains identifiable through each handoff and that motion communicates its relationship rather than merely changing the layout.

At native size, check highlight bounds after crop, scale and translation: borders must clear the intended text and exclude the following heading or unrelated content. Verify framing keeps an actionable control visible when it is used. Inspect source-derived crops for unrelated names, stale labels and burned-in overlays. Check readable excerpts against their exact source and ensure they do not obscure the operation. Correct only the affected composition or framing, note the observed defect and corrected output, then rerun the affected interval and joins. Apply the director's issue-driven revision policy instead of fixed-count critique rounds.

## Keep results and scope intact

Keep captures, dependencies, benchmarks and media in the authorized external artifact location, never in the repository or installed skill. Preserve unchanged source, recordings and approved audio. Save full tool output once, inspect targeted results, and rerun only for changed inputs or a specific failed check. Record prompt-to-draft timing separately from renderer timing and approval waits. A fast render is not a measured end-to-end draft.
