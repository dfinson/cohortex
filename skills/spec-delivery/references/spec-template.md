# Human specification template

Write the specification in session artifacts or the user's chosen external
system for the person deciding what to build and why. Use a tracked repository
path only when the user explicitly authorizes it. Content approval is separate
from permission to commit the artifact. Preserve an accessible approved
snapshot with its immutable version or exact-byte SHA-256 and approval reference.
The reader must understand and judge the proposal without the conversation,
source tickets, or execution plan. The reader understands the problem and
the change; within that, simplicity wins. Keep only what the approver needs to
judge the change, plus every decision they must make. A template slot, review finding
or process note (approval status, review history, how the page was made)
earns no place by itself, and decisions sit on the page, never in a chat
menu. Proportionality has a floor as well as a
ceiling. Trimming removes implementer-facing detail first (code, mechanism
internals, proof, unfeared cases) and keeps reviewer-facing material: the
product context, the screens described below and the rules the reviewer
judges.

First synthesize the smallest coherent mechanism using existing capabilities.
Keep the complete opportunity catalogue (outside the specification unless
requested), selected implementation contract,
optional experiments and policy choices distinct. A request for comprehensive
understanding does not select every discovered opportunity for delivery.
The main reading path must make the referent of "implement it" unmistakable.
Open every specification with one compact orientation under the title:
what the product does for the affected people, what fails or is missing today,
and the proposed change and why it matters. Combine these functions rather
than writing separate context, problem, outcome, proposal and scope summaries.
Supply the product background this audience needs, not a product tour or a
fixed sentence count. This orientation survives every trim. It states the
outcome without restating what the architecture figure shows. Every reader
knows the page seeks approval, so no "decision sought" block or sentence
states it. Name a material exclusion in one scope line when it changes the
approval boundary, with any risk the approver accepts because of it beside
it. A real fork sits beside the behavior it affects: in the full shape's
Decisions section, beside its rule for a small change. There is no in-scope list: the
proposal is the scope. Name a non-goal only when a reader would reasonably
expect it to be included. Explain alternatives beside the choice
they justify, not in another opening inventory: a rejected alternative is
faded in the figure that compares it or takes one line beside the choice it
lost to.
A change to visible behavior also shows the screen today beside the proposed
screen, true to form. Account for every newly reachable state. Stages sharing
an interaction pattern can reuse one representative view with their distinct
content, actions and outcomes visible beside it. Give materially different
states their own views. Preserve this comparison in either shape.
The page does not repeat the opening in a closing line. Define each
internal term where it first appears, or replace it with what the user sees. Name
revisions by number; a hash never appears in visible text. Name commands,
agents, files and settings in words: visible text carries no inline code,
path, function name or command line, except a public contract the reader
approves, shown in a code frame. Omit empty
decision sections and a changelog for a new draft rather than inventing
content to fill the template.

Settle every choice the work item or user leaves to judgment with the
recommended reversible default, and state it as a rule, not a question. Only a
real fork goes to the approver: the request or user leaves it genuinely open,
its options lead to materially different outcomes, and it is costly to
reverse or needs authority the author lacks. A choice that already has a
supportable recommendation and is cheap to change later is a rule.

Describe behavior in product terms. File, module, function and field names,
per-file change lists, code-path walkthroughs and how values are resolved
internally belong to delivery and the conversation, not this page. So do
links to source, commits or line ranges. Tuning parameters (buffer, pool and
batch sizes, thresholds, timeouts, retry counts) are implementation detail
too: show the choice and its reason, and put the values behind a disclosure
beside it. How a number was derived goes in a disclosure beside that number,
never in the reading path. For a bug, the reproduction and why
the work was filed are product facts the page states. An uncertainty the
approver must weigh becomes a rule or a real fork. An exact
interface appears only when it is itself what the reader approves: a public
API, schema or contract that consumers outside the change rely on. A change
that alters how parts fit together is drawn in `technical-illustration`'s
technical views, not narrated in paragraphs.

A delegating brief is evidence, not the shape of the page. When it prescribes
content (a number of journeys, sections or components, design questions to
answer in the specification, or decisions to return to the approver), size
the page under this template anyway and say in the return what was declined
and why.

A review finding adds content to the specification only when it names a
concrete scenario in which the selected outcome fails as written. The
correction then changes or adds the smallest rule that prevents that failure,
rewriting or deleting the text it concerns, never appending a caveat, legend
or note beside it. Coverage, completeness and edge-case findings without such a failure, and
reviewer suggestions without an explicit user scope decision, stay in the
review record, not this specification.

When revising a rejected or criticized specification, change only what the
feedback names and keep everything else. Trace a complaint about the page's
form to the rule that allowed it, correct every passage that rule produced,
and name that rule in the review record so later specifications do not
repeat it. A complaint about length removes
implementer-facing detail, never the product context or the screens. A
complaint about missing context, clarity or UI adds the named material, not
the removed detail. Do not swing to the opposite extreme. A revision that
restructures the page, even without changing its meaning, gets the full
[Approval checks](#approval-checks) again before it is presented.

Choose the shape before drafting. A small change is a bug fix or a small
feature or behavior change confined to one feature or flow of the existing
product. It changes no public interface, schema or contract that consumers
outside the change rely on (internal plumbing the change itself owns does not
count), carries no data migration, security or irreversible risk, and leaves
at most one real fork. Use the [small-change shape](#small-change-shape) for
it. When any condition fails, use the [full shape](#full-shape) and keep every
block that passes the removal test under [Approval checks](#approval-checks).
Investigate an uncertain condition rather than choosing the full shape to be
safe. Edge cases, reviewer questions and a kickoff's requests are not reasons
to choose it.

Use a visual-led Markdown source set with Hugo shortcodes, built by Hugo with
Starlight's look carried over, by default, following
[the document guidance](../../design-writing/references/html-specifications.md),
unless the user, or a tracker template the user's work requires, specifies
another format. A delegating agent's brief sets the location only; a path or
extension in it is never a format request. Build and serve
the reading site locally with a left-hand table of contents only when it has
at least two entries (one hamburger on mobile, never a right-hand list, none
for a small change), full-width content, designed
components and complete static/print content. An explicitly required offline
copy needs a verified supported export. Build from the shared template and use
its components: the How to comment panel and the acceptance list, with
acceptance criteria and risky paths as data. Never hand-write a replacement
panel or acceptance list, and name the review
round in words ("Review round 1"), never a slug.
Keep the How to comment panel hidden by default, including on first visits.
Open it only from the Commenting help control, without hiding the passage
Comment controls.
The structure
below defines the content, not a requirement to deliver raw Markdown or to
give every part a heading.
Editable source and the generated reading copy are one proposal at the same
revision, not a companion execution plan. Preserve the exact reviewed version
in the approval record.

Every reading site is commentable through
[contextual review](collaborative-review.md), with sharing beyond the user's
machine as an option. Bind annotations, question answers
and discussions to the reviewed source version. Keep feedback beside its
passage or screen, provide a general discussion, and reconcile it with the
intent baseline before revising. The feedback set and reading copy are not
competing specifications. Record disposition and the resulting revision,
not just whether a thread was resolved.

Use representative views, comparisons and sequences to make consequential
design and mechanisms judgeable before implementation, each in the form
`technical-illustration` chooses from the content's shape and readable
without its surrounding text. Keep the precise
contract visible beside the explanation. Do not add a summary or decorative
images above an unchanged text wall. State each fact once and link to it
rather than restating it: every number and claim has one home across the
opening, body, figures and acceptance. Bounded interactions may let the reader
change an assumption while acceptance criteria remain fixed. Provide reset,
accessible static/print equivalents and no implication of approval.

Use no tables unless there is no other way to present necessary information.
Being shorter, conventional, agent-parseable, or useful for tracking is not
sufficient. This template needs no tables, and no disguised table of labelled
fragments. When a sentence or short list cannot carry shaped content (cases,
options, steps, states, variants, quantities), use the component that
design-writing's HTML specification guidance maps to that shape. Numbers are
never a reason for a table: comparisons, trends and costs have chart forms
there. Prose connects and explains them. A list of one-line rules carries a
small change's cases without one.

Explain experience and reasoning at guide level. The opening orients,
Experience owns behavior, How adds mechanisms and tradeoffs, and Acceptance
identifies evidence. Merge or omit sections with no distinct job. Give each
rule one canonical home, retaining only enough context for a standalone check.

Under How, explain relationships, not a fresh problem/proposal/rationale
for each task. Use an h2 only for a reader question worth jumping to,
not each research topic. Name behavior, such as "Preserve zero-valued report
amounts", not lane codes or slogans. Add reference-level
detail only for a public contract the reader approves, such as a signature,
compatibility rule or schema that consumers outside the change rely on, and
keep it precise. A failure condition stays a product-level rule. Connect that
detail to the same examples and behavior instead of repeating an inventory.

Do not add acceptance IDs, lane keys, file inventories, file-by-file
walkthroughs or coupling bookkeeping to explain the plan. An "implementation-ready" label does not make these fields
part of a human specification. If executable delivery needs metadata, obtain user
authorization for an [execution plan](execution-plan-template.md). Do not
create a companion document merely to move unreadable content elsewhere.
Keep concrete requirements, scope boundaries, observable acceptance, exact
business constraints, public contracts and the rationale for real forks here,
in product terms. Which code implements them is delivery's concern:
spec-delivery derives it from the approved rules. An unknown assignee or
dependency stays unknown rather than being invented.

### Small-change shape

After the opening, each rule is one short sentence. A small change
has no table of contents: leave the right-hand list off as every
specification does (no `toc: true`), and also hide the left sidebar
(`sidebar: { hide: true }` in the page's front matter). Its only figures are,
for a visible change, the screens today and proposed and, when the change
crosses a component boundary, one technical view. A change with no screen of
its own has no today-versus-proposed figure and no mock text panels standing
in for screens: its technical view, when it has one, is a single view that
labels what is added, changed or removed. It has no
tabs, switchers or playgrounds, no design or implementation section and no
decision section.

```markdown
# <Meaningful outcome>

<Only the template's Share control sits above the context: no status,
revision, owner or review-round line.>

<One compact orientation, with no heading of its own: the needed product
context, today's problem, the proposed change and why it matters. No
separate summary and no decision-sought statement.>

## The change

For a visible change, show the screen today beside the proposed screen and
every newly reachable state, using shared views where the pattern repeats.
Add only reproduction or experience detail the opening and screens do not
already establish. Omit this heading when the opening carries the whole
change and no comparison is needed.

## Rules

One line per rule, in product terms: the new behavior, each choice settled by
its recommended default, the existing behaviors a reviewer could fear the
change breaks, and what the user sees in a newly reachable state.

## Acceptance

The acceptance criteria, one line each. Then a short **Risky paths** list:
each item a predicted defect and the path, from the real entry point to an
observable result, that would expose it. Then a short list of the focused
unit tests that prove the remaining rules, one line each, named by the rule
it proves, including the original failure for a bug. No status line:
delivery and review choose and run journeys from the risky paths under
acceptance-journeys and record results in their reports.

<Nothing follows Acceptance except a requested catalogue or changelog, and
nothing restates what is approved. A real fork, at most one, sits beside its
rule.>
```

### Full shape

```markdown
# <Meaningful outcome>

<Only the template's Share control sits above the context: no status,
revision, owner or review-round line.>

<One compact orientation, with no heading of its own: the needed product
context, today's problem, the proposed change and why it matters, then a
scope line only for a material exclusion and the risk accepted with it. No
decision-sought statement and no separate outcome, moves or scope
inventory.>

## Experience

Use a descriptive heading for the reader's question. Show the changed
experience, with today's screen beside the proposed one and every newly
reachable state accounted for. Reuse a shared frame or journey for repeated
stage layouts, keeping their distinct content, actions and outcomes visible.
Give a state its own view when it exposes an action, consequence or failure
that the shared view cannot explain.

Keep the behavioral contract here, organized around the user's flow or
meaningful groups of rules. State each independently assessable rule once,
with its trigger and outcome. Where a risky path demonstrates a rule, place
a "Verified by" link beside the rule to that path (the template's verified-by
component), so the reader meets the rule and its evidence together. Keep
exact business values, constraints and preserved behavior the reviewer could reasonably fear this change breaks.
Let screens carry visible layout and interaction, with text supplying rules
they cannot establish. Do not narrate controls already visible.
Distinguish observed failures from proposals.

## Decisions

Only real forks, as defined above, appear here, before the detailed work, as
decision cards beside the behavior they affect. Each option is its own card,
and selecting it shows its concrete consequence in the shared frame. Explain
the supported recommendation, alternatives that matter, and what depends on
the answer.
Keep recommendations distinct from agreements.
A settled choice belongs with its behavior or design rationale, not in a
"settled decisions" inventory. Omit this section when there is no real fork.

## How

Explain the overall mechanism, why it addresses the problem and how the named
tasks work together, drawn in `technical-illustration`'s technical views when
the change alters how parts fit together. Keep the level of
detail sufficient to judge feasibility and consequential tradeoffs. Describe
only established prerequisites.
Reuse current functionality before introducing new abstractions or services.
One coherent change normally stays in one reviewable patch. Describe a delivery
split only when its independent outcome, risk or dependency justifies it.

Keep only rationale, genuine prerequisites, constraints and failure guarantees
not already specified in Experience. Explain settled consequential choices
where they belong. Do not repeat the user journey, scope, unchanged behavior
or completion conditions for each component.

Where the change affects a public contract, add that contract in the same block:
the interface, exact rules and failure behavior, through the preceding
examples. State one independently assessable behavior at a time, with its
trigger and outcome, without duplicating Experience rules. Use a switcher or
playground only for interacting cases that one-line rules cannot carry.
Preserve existing scenarios and constraints when revising. This is a precise
behavioral contract, not a command list, file walkthrough or implementation
recipe.

## Acceptance

Use decisive observable checks against the contract above, not a second
requirements catalogue. Keep it a short summary that links back to the rules
it checks: a criterion names what evidence establishes success, never the
rule again, and sets its `rule` field to the rule's anchor id (the id the
rule's heading generates, or an explicit `{#id}` attribute on it, with
`ruleTitle` as its readable name) so the card links back. A check may cover
related rules while keeping distinct pass
conditions explicit.
Follow with **Risky paths** for failures that need a real flow to expose them:
name the predicted defect, real entry point and observable result, not a
click-by-click script or a compound inventory of every edge case. Preserve
exact boundaries and meaningful failure distinctions.
Show no status line. Delivery and review expand these into journeys under
acceptance-journeys and record results in their reports. Keep planned checks
distinct from results, and do not let acceptance silently require a new
coordination, metrics or evidence framework outside the selected change.

## Other opportunities (only when the request asks for a catalogue)

Otherwise mention unselected opportunities, experiments and journeys in the
conversation, not here.
Retain the complete opportunity inventory as reference cards with concise
evidence and selection status. Distinguish unselected opportunities,
experiments and policy decisions.
These entries are not implementation obligations or an implied backlog.
Do not repeat full requirements, ownership and acceptance machinery for each.

## Changelog (only for post-approval changes)

Record post-approval changes with their dates, reasons, and prior approved
revision number.
Do not invent amendment history for a new draft.
```

## Approval checks

The human specification owns selected behavior, scope, rationale, observable
acceptance and real forks. A writing or revision request produces this
artifact, not an unsolicited execution brief.

Assess coverage and comprehension separately. Then assess proportionality
with a removal test: remove any block, sentence or component whose removal
would neither change the reviewer's decision, nor make the proposal harder to
understand and judge, nor leave a requirement, constraint or acceptance
condition of the selected outcome unstated. Repeating a stated fact does not
aid understanding. Investigation evidence, implementation detail, edge cases
no reviewer would fear, a list of unaffected cases, an unrequested catalogue
and a recap usually fail it. Needed product context passes, not every
background sentence: the reader must be able to judge why the change matters.
For a visible
change, the screens today and proposed always pass too: without them the
reader cannot see what changes. There is no word
limit in either direction: a large multi-component change keeps every block
that passes. Size is still a symptom. A small-change page that runs past its
rules and acceptance, or a full page whose length tracks the template rather
than the change, almost always carries implementation detail, padded cases or
settled choices posed as decisions. Remove them rather than changing shape.
A page too thin for the reviewer to judge the change fails as surely as a
padded one: restore the reviewer-facing material it lacks, not the removed
detail.
Show a left-hand table of contents only with at least two entries (none for
a small change), few headings and meaningful section and
question names. Each fact appears once. Prove it with three explicit passes
over the rendered page before presenting it:

1. **Duplicate scan.** List every number and claim across the opening,
   body, figures and acceptance. Keep one home for each and turn every other
   occurrence into a link or delete it.
2. **Table count.** The count is zero unless a table carries necessary
   information no other form can, under the no-tables rule above.
3. **Form versus effectiveness.** For each block ask whether its form helps
   the reader judge the change or only looks formal: a list of in-scope
   items, pasted tuning values, a table of numbers a chart would show, an
   acceptance list that restates the rules, a rejected alternative given more
   than one line or an unfaded place in its comparison figure, or an
   interactive piece added beside the text it should replace. Change the
   form, or remove the block.

Beyond the product context, supply
the background this audience needs without repeating its product knowledge.
Introduce relevant context before actions and use connected complete
sentences that name who acts, not fragments or a legend for internal labels. Question answers
belong in their own UI, with options and consequences beside the affected
behavior. Annotating text, exploring a scenario and picking an option do not
establish approval; only the owner's approval in chat or with the page's
Approve button does.

Trace each selected requirement,
constraint and preserved case to the proposal, and each proposed change back to
its purpose or justified support work. Check cross-requirement interactions,
not only individual acceptance statements.

Read the guide-level explanation without commands, path inventories or links.
The reader must be able to explain the problem, bounded proposal, reason,
consequential constraints, rules, acceptance and any real fork. Reference-level
detail must clarify a public contract, not introduce an undisclosed behavior
or choice. Revise when decisions are buried, a settled choice is posed as a
decision, files, functions or fields appear outside a public contract,
paragraphs mix independently assessable rules, a paragraph enumerates more
cases, options, steps, states or variants than a single sentence holds and
neither one-line rules nor an interaction carries them, a figure needs its
surrounding text, a legend or a caption to be understood, a change to how
parts fit together is narrated instead of drawn, a visible change lacks
the screen today beside the proposed one, a product frame differs from the real product, or
repeated qualifications hide the point.
An executive summary above an unchanged dense body does not pass. Neither a
coverage checklist nor fewer words proves comprehension. Restructure without
dropping requirements. Keep a real fork open rather than guessing it, and
settle every other choice by its recommended default.

If the human authorizes an execution plan to start delivery, it owns exact
operational metadata and maps every criterion and task back to this explanation.
Resolve contradictions and approve the identified versions of both artifacts
before the affected lanes start, without requiring a product Git commit.
Use the [execution-plan rules](execution-plan-template.md#execution-plan-rules)
for criteria, write sets, dependency checks, and gates. A readability edit cannot
silently change required behavior or widen an operational contract.
