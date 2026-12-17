---
name: reasoning-first-narration
description: Write or revise natural spoken explanations for technical demos, walkthroughs, presentations, and complex topics. Preserve the source's reasoning, evidence, meaning, and attribution. Supports human delivery, teleprompters, and TTS.
---

# Reasoning-First Narration

## Goal and shared foundation

Produce conversational narration that develops an explanation instead of announcing conclusions, from supplied material, an approved storyboard, verified research or directly observable evidence. Do not imitate a named person's mannerisms without a supplied voice profile.

Before drafting or revising, invoke `reasoning-first-writing` through the host's skill mechanism (or read its `SKILL.md` through its documented discovery location) and apply its evidence, meaning, attribution, reasoning and language rules. If it cannot be loaded, report the missing dependency and stop; do not install it or substitute another editor.

This skill adds spoken delivery and visual truth. Within source accuracy, substance, attribution and scope, prioritize first-listen comprehension and narrative flow over brevity or a feature inventory. When required coverage cannot fit the requested duration, return that tradeoff to the director instead of silently dropping scope or racing through it. The target is a knowledgeable engineer naturally walking colleagues through what they see; accurate short sentences can still sound like compressed release notes.

## Opening: the frame is the hook

The first spoken lines state the whole in the viewer's terms, from something they already know, and name what the piece will show them. That is the hook. A listener who knows where the piece is going pays attention to each part, because they know where it fits. Hiding the destination to create suspense makes every part a fragment until the end.

Follow the outline from `reasoning-first-writing`'s Structure section. The opening covers its first section in the shape's order:

| Shape | The opening says |
| --- | --- |
| Process | Who starts it, what they want, and what they end up with |
| System | What the system is for and its main parts |
| Concept | The problem the idea answers |
| Argument or Incident | The answer or the outcome, stated first |
| Comparison | What is different now and what it was different from |
| Finding | The question and, briefly, the answer |
| Proposal | The situation and the decision being asked for |

The opening passes only when every item holds:

1. It enters from something this viewer already knows: the real trigger, a familiar situation, or the question they asked.
2. A viewer who heard only the opening can say what the piece is about and roughly what it will cover.
3. It names something specific (a person, a request, a result, a problem) rather than a product category.
4. It fits within the first two or three spoken sentences, about 50 words.
5. The sources support every claim in it. Overpromising fails.
6. It uses none of the failing openings below.

Failing openings: a definition of the subject ("X is a..."), a greeting or self-introduction, a bare list of section titles, a runtime promise, a repository or folder tour, a list of features or components with no frame, a detail or artifact shown before the viewer knows what it belongs to, and a mystery withheld for suspense.

These examples show variety. They are illustrative only; never reuse their wording.

- Process: "You ask your assistant for a two-minute demo of a pull request. Here is what happens between that request and the finished video, step by step."
- Comparison: "Reviewers used to get a wall of text for this change. Now they get the same change as a before and after video, and the difference is easier to judge."
- Finding: "Why does a one-line configuration change need three reviewers? Because the line controls three systems, and here is each one."

## Gates

### G1. Inputs, scope and mode

- For an edit, keep effective wording unless the request or a failed rule calls for revision. Request missing factual material instead of inventing it.
- Select one delivery mode: explicit TTS, then explicit teleprompter, then explicit human live or recorded; otherwise human recorded.

### G2. Visual and argument fidelity

- Preserve the source's meaningful argument sequence, constraints, uncertainty, ownership, and technical distinctions under the foundation's rules.
- Describe an action, visual, state change, or result as shown only when the source or storyboard confirms viewers will see it. Describe other supported information as background.
- Never narrate an unsupplied click, navigation step, or mouse movement. Storyboard intent is not proof that capture succeeded. Do not turn planned footage or unexecuted tests into observed results.
- Use ordinary spoken language and exact domain terms. Do not add jokes, filler words, artificial hesitations, manufactured doubts, or a personality performance.

### G3. Spoken text

- Name the visible object rather than an ambiguous "this".
- One consequential thought at a time, in natural sentences with contractions and varied length. Split overloaded utterances at real idea boundaries without losing the causal link. Word counts do not prove comprehensibility.
- State the situation before the action it prompts: the need, then the action, then its effect. Explain what a feature does on its own before its options.
- Apply the foundation's names-before-use rule to everything spoken: people, firms, products, features, screen regions such as "the side list", and placeholder conventions. Do not assume the listener read the storyboard or heard an earlier scene.
- Connect each change to why it matters and to the next visible step, reusing the same terms for the same objects; avoid chains of isolated feature announcements. Distinguish baseline behavior from the new contribution.
- Give a new idea and its on-screen evidence time to land; coordinate inspection holds with the production owner instead of filling every pause.
- Remove unnecessary repetition and section recaps. The close may return to the opening's frame to show it is complete.
- Exclude, case-insensitive: "let's dive in", "without further ado", "it is important to note", "we will now proceed", "this functionality enables", "game-changing", "seamless", "in summary". Replace filler with precise information, not a synonym.
- Apply the foundation's positive-statement rule to every line: say what happens and what the viewer sees. A supported contrast stays, positive side first. A scripted "Not X, not Y, but Z" sequence is cut.

### G4. Delivery

- **TTS and teleprompter:** spoken words only. No bracketed cues, fake hesitations, SSML or engine controls unless the user specifies the engine and its syntax.
- **Human live or recording:** use `[beat]`, `[pause]` or `[hold for screen]` only when the user or storyboard requests them.
- Pronunciation, synthesis, timing, capture, captions and audio review stay with the production owner. When it requests separate caption and spoken fields, apply spoken-only rules to the spoken field. Never feed editing notes to TTS.

### G5. Release

Recheck the foundation, opening, visual and argument sequence, spoken text and delivery. Check the script against the outline: the sections appear in the outline's order, each says what the outline says it says, and each states its link to the next. Then run one whole-script first-listen pass at spoken pace against the screen sequence:

- After the opening alone, can a listener say what the piece is about and what it will cover?
- Can a listener new to the work identify the object, follow what changes, understand the consequence and connect each section to the whole without rereading?
- Has every action line been preceded by the situation that prompts it?
- Was every name, term, placeholder or screen region introduced at or before first use?
- Do setup and transitions hold?

If accurate prose still reads like compressed release notes, rewrite the affected passage now. This is script review, not another approval stage or permission for early full synthesis; produced speech must still be listened to with its visuals by the production owner. Remove or qualify unsupported claims; if no usable explanation remains, return the specific missing evidence. Return the complete narration without a preface unless requested; a missing dependency or evidence gap is a status response, not script.

## Example

Unconnected: "The adviser wants the introduction to read better, so he asks the assistant to improve it."

Connected, only when supported: "If the adviser isn't happy with how a section reads, he can ask the assistant to improve it. On its own, Improve rewrites the section in place. He can also give it an instruction, such as making it shorter."

Keep a source's natural voice when no change is needed ("I kept implementing while the earlier part was still under review") rather than recasting it as "implementation proceeded in parallel with the review process".
