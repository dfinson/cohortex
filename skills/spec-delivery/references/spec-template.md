# Human specification template

Write the specification in session artifacts or the user's chosen external
system for the person deciding what to build and why. Use a tracked repository
path only with explicit authorization. Content approval is separate from
permission to commit the artifact. Preserve an approved snapshot with its
immutable version or exact-byte SHA-256 and approval reference.

The ideal specification is top-down, self-contained and short enough to read
without instruction. It starts with the outcome, explains only the behavior and
reasoning needed to judge that outcome, and ends with observable acceptance.
It does not need to prove that every template section was filled.

## Canonical structure

```markdown
# <Meaningful outcome>

<Compact opening. State what the product does, who uses it, the problem or
limitation today, the proposed change, why it matters and why this change is
sufficient. State a material scope exclusion only when the reader could
reasonably mistake it for included work. Do not repeat this opening later or
state the decision sought.>

## Behavior

<Describe the externally observable behavior in meaningful groups. Give each
independently assessable rule a trigger and outcome. Preserve important existing
behavior, material error paths, permissions, state changes and public contracts
when they affect this change.>

## Decisions

<Include only genuine forks. A genuine fork is left open by the request and
evidence, has materially different outcomes and is costly to reverse or needs
authority.
Show each option and consequence beside the behavior it affects. Record the
recommended default separately and settle every other choice as a rule. Omit
this section when no genuine fork remains.>

## How

<Explain at guide level why the selected mechanism is sufficient and how the
meaningful parts fit together. Add reference-level detail only for a public
contract consumers outside the change rely on. Omit this section if the
opening and behavior already carry the reasoning.>

## Public contract

<Include only for an API, schema or other interface consumers outside the
change rely on. State exact trigger, result and failure behavior. Omit this
section otherwise.>

## Acceptance

<Give decisive observable checks against the behavior above. Cover the real entry
point and resulting state without a second requirements catalogue. Add a short
Risky paths list only for failures that need an end-to-end flow to expose.>

## Other opportunities

<Include only when the request explicitly asks for a catalogue. Keep unselected
opportunities, experiments and policy choices clearly separate from delivery
obligations. Omit this section otherwise.>
```

The page is complete when the reader can answer five questions:

1. What changes for whom?
2. What existing or newly reachable behavior changes?
3. Why is the selected mechanism sufficient?
4. Which, if any, genuine choices remain open?
5. What observable evidence establishes success?

## Length and density

Use the canonical structure, but not every heading or example. A bounded change
can be one opening paragraph, three or four behavior rules and an acceptance
list. A large change keeps every block needed to explain meaningful behavior,
interactions, tradeoffs and acceptance. Length follows the reader's judgment
task, never a template's slot count or a target word count.

Prefer direct prose and short lists of independently assessable rules. Use a
table only when no list or prose can express a necessary comparison. Use a
diagram or screen comparison only when it carries the behavior faster than text.
Do not use implementation detail, task IDs, file inventories or execution plans
to create false completeness.

State each fact once in its canonical home. Link to that home instead of
repeating it. Remove background that the reader already knows, edge cases nobody
would reasonably fear, investigation history, repeated summaries and settled
choices posed as decisions.

## Writing the parts

### Opening

Start with a concrete user or system outcome. Name today's failure or limitation
and the proposed result. Explain why the proposed mechanism is sufficient.
Keep it compact. A material exclusion belongs in this opening, with the accepted
consequence, so it changes the approval boundary rather than becoming a
later inventory.

### Behavior

Put externally observable behavior in product terms. Each rule should state a
trigger, outcome and material constraint or error behavior. Keep one canonical
rule in one place.

Distinguish requirements from explanation and proposals. Preserve normative
words such as MUST and SHOULD. Do not soften them. Preserve exact public values,
negations, compatibility promises and boundaries established upstream.

Use examples to clarify interacting rules. Do not use examples to replace the
rule or expand the acceptance catalogue. Preserve existing scenarios and constraints
a reviewer could reasonably fear this change breaks.

### How

Explain at guide level mechanisms and relationships only where they affect the
decision. Add reference-level detail only for a public contract consumers
outside the change rely on. Include genuine prerequisites and consequential
tradeoffs. Reuse existing capabilities before introducing services or
abstractions.

Tuning values are implementation detail. State the selected choice and its
reason; place exact values behind disclosure only where the active reading
format supports it. Code, file, function and field names stay out unless a
public contract requires them. Do not add implementation lanes or task
breakdowns to a human specification.

### Decisions

A settled choice belongs with the behavior or rationale it affects, not in a
settled-decision inventory. Only unresolved choices that meet the genuine-fork
test belong here.

For each fork, state the option, its concrete consequence, the supported
recommendation and what depends on the answer. Keep recommendations separate
from agreements. An unanswered genuine fork remains open. Do not guess.

### Acceptance

Acceptance proves the selected behavior, not every discovered opportunity.
Keep checks decisive and observable. A check may cover related rules when its
distinct pass condition remains clear.

When a real entry point and flow are needed to expose a defect, add that
predicted defect, entry point and observable failure to Risky paths. Do not turn
the section into a click-by-click journey or a catalogue of every edge case.

## Format and visual reading

Specifications default to Markdown with Hugo shortcodes and a locally served
reading page with Starlight's appearance. Preserve one editable source set and
one reading copy at the same revision.

Build from the shared template with:

- a left-hand table of contents only when the page has at least two entries
- one hamburger navigation item on mobile
- no right-hand table of contents
- full-width content
- light and dark appearance
- keyboard access
- complete static and print reading
- the shared commenting control and acceptance components

A small page has no table of contents.

A screen change uses today and proposed views only when the comparison changes
the reader's understanding. Show newly reachable states when they expose a
different action or consequence. Do not invent mock text panels for a change
without visible behavior.

A mechanism change uses a focused technical view only when the reader needs to
judge component relationships or tradeoffs. Keep labels descriptive and make
the view understandable without a caption.

At 320 CSS px, allow a genuinely two-dimensional view to scroll inside its own
frame. Do not shrink a diagram until it becomes unreadable. Print must expand
every state used in the proposal.

Every reading site is commentable. Hide commenting help until opened. Keep
process notes, status, hashes, revision lines and storage details out of the
visible specification.

## Removal test

Remove a block only if all of these remain true:

- the reader can still explain the bounded change
- no consequential constraint or genuine fork disappears
- no required behavior or acceptance condition disappears
- the reasoning is not weakened
- the block does not add evidence needed for a material claim

Investigations, implementation detail, unfeared cases, repeated facts and
settled choices are removed first. Needed product context remains. A
coverage checklist and an executive summary above an unchanged dense body do
not make the result readable.
An executive summary above an unchanged dense body does not pass.

## Approval checks

Before presentation, check the rendered page:

- Assess coverage and comprehension separately.
- Trace each proposed change back to the accepted intent and remove obligations
  that are not needed for that intent.
- The opening names the problem and proposed result.
- The behavior is externally observable and independently assessable.
- Existing behavior a reviewer could fear will change is preserved or explicitly
  addressed.
- The mechanism explains why the proposal is sufficient.
- Genuine forks are visible beside the behavior they affect.
- Acceptance proves the selected change and no unrelated framework.
- Every fact has one canonical home.
- No implementation metadata, source link or companion plan is required to
  understand the proposal.
- The page has no status, review history or process boilerplate.
- Small pages use no table of contents.
- Required public contracts remain exact.
- Print and static reading include every state.

The human specification owns selected behavior, scope, rationale, observable
acceptance and genuine forks. A writing or revision request produces this
artifact, not an unsolicited execution brief.
