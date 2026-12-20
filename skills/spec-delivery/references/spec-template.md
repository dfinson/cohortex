# Human specification template

Write the specification in session artifacts or the user's chosen external
system for the person deciding what to build and why. Use a tracked repository
path only with explicit authorization. Content approval is separate from
permission to commit the artifact. Preserve an approved snapshot with its
immutable version or exact-byte SHA-256 and approval reference.

The ideal specification is top-down, self-contained and scannable. It starts
with the outcome, shows what changes against today, organizes the rest around
the questions the approver will ask, and ends with observable acceptance. It
stays complete; density comes from shape, not from dropping content. It does
not need to prove that every template section was filled.

## Canonical structure

```markdown
# <Meaningful outcome>

<One sentence: the outcome, for whom. Then one short paragraph on what stays
fixed and any material exclusion the reader could mistake for included work.
Define a product term where it first appears instead of opening with
background. Do not repeat this opening later or state the decision sought.>

<For a change to existing behavior: a today and proposed table, one row per
thing that changes. Then the essence of the mechanism in one or two sentences:
what moves, and why that is enough.>

## <A reader question, such as "What a repair gets checked with">

<One section per question the approver will ask, named for that question, not
for a component, a stage or a template slot. Carry rules as described under
Rules below. Preserve existing behavior a reviewer could fear this change
breaks, material error paths, permissions and state changes.>

## Decisions

<Include only genuine forks. A genuine fork is left open by the request and
evidence, has materially different outcomes and is costly to reverse or needs
authority.
Show each option and consequence beside the behavior it affects. Record the
recommended default separately and settle every other choice as a rule. Omit
this section when no genuine fork remains.>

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
2. What changes against today, and what stays fixed?
3. Why is the selected mechanism enough?
4. Which, if any, genuine choices remain open?
5. What observable evidence establishes success?

## Length and density

Use the canonical structure, but not every heading or example. A bounded change
can be the opening, three or four rules and an acceptance list. A large change
keeps every block needed to explain meaningful behavior, interactions,
tradeoffs and acceptance. Length follows the reader's judgment task, never a
template's slot count or a target word count.

Density comes from shape. When several items vary along the same attributes,
such as today against proposed, or conditions that each lead to an outcome, use
a table with one row per item; prose that walks through a grid is the failure.
Do not use a table to lay out prose or a single list. Use a figure only when it
carries the point faster than text, in the form `technical-illustration`
chooses. Do not use implementation detail, task IDs, file inventories or
execution plans to create false completeness.

State each fact once in its canonical home. Link to that home instead of
repeating it. Say unchanged behavior in one line ("Unchanged:" with what it
covers), or not at all when nobody would fear it changing; never re-describe
it. Remove background that the reader already knows, edge cases nobody would
reasonably fear, investigation history, repeated summaries and settled choices
posed as decisions. A short concrete incident may motivate a rule when the
reader would otherwise question why the rule is needed.

## Writing the parts

### Opening

Start with one sentence naming a concrete user or system outcome. Follow it
with what stays fixed; a material exclusion belongs here too, with the accepted
consequence, so it changes the approval boundary rather than becoming a later
inventory. Today's limitation and the proposed result go in the today and
proposed table when the change alters existing behavior, then the mechanism's
essence: what it moves and why that suffices. A mechanism that needs more goes
in the section for the reader question it answers, not a separate section
about how the change works.

### Rules

Put externally observable behavior in product terms, in sections named for the
reader's questions. Carry each rule in one of two forms:

- **Condition table** when several conditions share the same consequence
  columns: one row per condition, each cell a short phrase.
- **Named bullet** otherwise: a short bold name for the rule, then its
  consequence and any material constraint or error behavior in a sentence or
  two. Lead with the rule's name, not a long "when" clause.

Keep one canonical rule in one place.

Distinguish requirements from explanation and proposals. Preserve normative
words such as MUST and SHOULD. Do not soften them. Preserve exact public values,
negations, compatibility promises and boundaries established upstream.

Use examples to clarify interacting rules. Do not use examples to replace the
rule or expand the acceptance catalogue. Preserve existing scenarios and constraints
a reviewer could reasonably fear this change breaks.

### Mechanism and detail

Explain mechanisms and relationships at guide level, and only where they affect
the decision. Add reference-level detail only for a public contract consumers
outside the change rely on, without a prose preamble before its code frame.
Include genuine prerequisites and consequential tradeoffs. Reuse existing
capabilities before introducing services or abstractions.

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
- The opening is one outcome sentence and what stays fixed; no background
  paragraph precedes the change.
- Sections are named for the reader's questions, and each rule is a named
  bullet or a condition table row that can be assessed on its own.
- Comparisons and condition grids are tables, not prose.
- Existing behavior a reviewer could fear will change is preserved in one line;
  unchanged behavior is not re-described.
- The mechanism's essence says why the proposal is enough.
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
