# Hugo spec-site template with the Starlight look

Shared template for Cohortex reading sites: specifications, code reviews and
the Technical Demo creative direction wizard. Hugo renders Markdown and
shortcodes. Starlight's header, sidebar, tabs, asides, code frames, fonts and
widths are carried over as Hugo templates, CSS and fonts. Commenting uses
`starlight-annotations` 0.5.1 through a `config.js` shim and the local server
in `serve.mjs`. [Third-party notices](THIRD_PARTY_NOTICES.md) lists the
carried-over parts and their licences.

The Cohortex installer copies this folder to `~/.cohortex/spec-site` and runs
`npm ci` there whenever the lockfile changes, so every installed agent builds
from the same template and dependencies. Copy sites from the installed folder,
not from a checkout.

The content and data folders hold the approved "Spec sites on Hugo" specification
as a worked example. Replace them for a new specification.

## Adapt

1. Copy this folder to the specification's artifact location.
2. In `hugo.yaml`, set `baseURL` to `http://127.0.0.1:<port>/` and `title`.
   The Share server uses the next port.
3. Replace `content/_index.md` (and add pages). Keep `content/annotations.md`,
   which is the All comments page. Replace `data/spec.json`,
   `data/review-questions.json` and `data/option_order.json` for the spec's own
   sections and questions.
4. Front matter: `toc: true` turns on the right-hand contents list (off by
   default; spec guidance never turns it on). The left table of contents lists
   the pages when there are two or more, otherwise the page's sections when
   there are two or more, and is hidden otherwise. `sidebar.hide: true` hides the
   sidebar for a bounded correction. `sidebar.exclude: true` keeps a page out
   of the nav.
5. Use the template's components for the review panel (`{{</* howto */>}}`)
   and acceptance (`{{</* acceptance */>}}`) instead of writing replacements.
   Each journey in `data/spec.json` has a `slug` (the anchor id only, never
   shown), a readable `title`, and `steps` as an array of short sentences,
   which render as a numbered list. Leave `status` out of a specification;
   when delivery records one, the journey shows it.

## Template first

Fixes to the site itself (client scripts, styles, layouts, `serve.mjs`) land in
this folder first. A spec site copied from here is then rebuilt from the
updated template; a fix made only in one copy regresses every other site. Spec
content stays in the copy. The annotation author record keeps its `agent` flag
in `assets/js/annotations/core.js` and `serve.mjs`, which this template owns,
so `npm ci` cannot drop it.

## Reviewer and agent identity

Private owner notes and answers are authored as `SPEC_REVIEWER_LOGIN` and
`SPEC_REVIEWER_NAME`. Public feedback uses separate signed reviewer identities.
When the name is unset, the page asks for it once, inline, on first use, keeps
it in the browser and sends it with each comment. Typed names never grant authority.

## Owner-only agent access

The server records a private launch URL in `<store>/owner-url`. Open it only on
the owner's computer. It establishes an HttpOnly, SameSite=Lax cookie named
for the owner port, so opening another review cannot replace its owner session.
Lax allows the initial top-level redirect from a link outside the site.
All owner routes require that cookie, the exact local
Host and, for browser writes, the exact owner Origin. Never tunnel the owner
port or share its launch URL, `owner-token` or `agent-token`.

Use the complete launch URL for the owner's "Open review" link and whenever
opening a fresh browser panel. The bare owner origin is not an entry link.
Verify that this browser shows the page and the expected owner controls after
the redirect and after reloading. A successful request in another browser or
an HTTP client does not verify this browser's session. HTML requests without
a session show recovery guidance, while API requests still receive 403 JSON.
Reopen the launch link once to recover a missing session. If the browser still
cannot retain it, keep the reading copy available. For a specification, accept
explicit approval of the named frozen revision in chat. Code-review posting
keeps its separate owner-site authorization contract. Do not weaken authentication,
use the agent token as owner authority, or make the user debug cookies.
Only the review address is for collaborators. The canonical handoff and
approval rules live in Cohortex's collaborative review reference.

In the local dashboard, open the complete private launch link from
`ownerAddress` for both inline review and new-tab actions. Automatic thumbnails
use only the reviewer address. A dashboard on a different loopback hostname
must open the owner copy in a new tab rather than rely on a cross-site iframe.

Shared links contain only the public reviewer HTTPS URL. Devtunnel audience
authentication grants feedback access, not ownership. For a tenant share,
create and verify a tenant `connect` access entry, not just the tunnel owner's
default access. Host only the reviewer port with
`--host-header "127.0.0.1:<review-port>"` and
`--origin-header "http://127.0.0.1:<review-port>"` so forwarded requests match
the review server's allowed origin. Never tunnel the owner port or attach
owner credentials to a shared URL. Verify shared reading and feedback without
an owner cookie, with Approve, Share and Post absent.

The public review port always assigns a signed random reviewer identity,
regardless of typed names, claimed logins, cookies, client IDs or agent flags.
Collaborators may save feedback and tag people. The server signs complete
records with `agentAccess`, and counts an approval only when its signature
names the owner. The watcher does not check signatures, provenance or tags:
it skips the agent's own replies and, in its default mode, wakes the agent on
every other note, answer, share or approval record, deferring to people only
a comment whose mentions name only people. With `--channels share` it wakes
only on share requests, approvals and comments that mention the agent, and
defers the rest until incorporation. Choose that mode for a shared round so
collaborators' comments wait for the owner.
Owner Share, Approve and Post controls remain separate signed lifecycle requests.
This boundary applies to specifications and code-review sites alike.
Legacy unsigned records must not be relabeled as
owner-authored, and legacy unsigned approvals no longer close the review.

At start `serve.mjs` reuses the token in `<store>/agent-token`, or writes a
random one there when the store has none, so a restart never changes it. A POST
to the private owner port's `/_annotations/api` or `/_review/answers` carrying
it in the `X-Spec-Agent` header is authored as the agent named by
`SPEC_AGENT_NAME` (Spec Master when unset, The Nitcracker on a code review) and
shown with a bot icon and an "agent" label, never under the reviewer's name.
The owner port accepts the token on no other route, and the public port
refuses agent-token requests. The watcher's `reply` requests name that owner
port. On a code-review site (`data/record.json` names a reviewed head),
`/status` reports `kind: code-review`, Approve is hidden and the approve route
answers 409, because a code review stays open until explicitly closed.
Visible text never shows revision hashes.

## Mentions and presence

Typing `@` in a note, a reply or an answer field offers the people in this
review, Spec Master first and marked as the agent. `GET /_review/people`
returns them with `you`, the configured owner name only on the authenticated
owner port, and `mentions.js` owns
the list, the highlighting and the reader's own name. The server stores the
names a new note, reply or answer mentions in its `mentions` field. Mentions
reach people on the page only: a "Mentions you" filter in the panel header and
a dot on the Notes button.

`GET /_review/presence` returns `{ state }` by the same rule
`review-watcher.mjs` uses, with no time limit. The review is open from Spec
Master's first watch (`<store>/review.json`) until an approval of the frozen
revision or a coordinator's close note (`<store>/closed.json`) is recorded
after it opened. While it is open the state is `watching` when the watcher in
`<store>/watcher.json` is alive and beat within 20 seconds, and `replying`
otherwise; it is `away` only before the review opens or after it closes. A
visible page asks every 5 seconds, shows the state under the panel header and
refreshes notes and answers without a reload. When the page cannot reach the
server at all, the panel says "The review server has stopped. Your typed note
stays in this tab. Send a chat message and the page comes back." and a failed
Save keeps the typed note editable. Each asking page updates `pageSeen` in
`<store>/server.json`, which also records the server's PID and port; it is
information only and never closes a review.

On start the server writes `<store>/server-recipe.json` (working directory,
Node path, arguments, `SPEC_*` settings, port and log path) and appends its
output to `<store>/server.log`. Every watcher command except `probe` restarts a
server that does not answer from that recipe, and a running watch checks it on
each beat, so a page comes back on the next chat turn after the app restarts.

## Share control

`{{< share-button >}}` outputs an empty `.share-slot` and loads
`share-client.js` from the Share port. The client injects its own styles, moves
the slot to the end of the Starlight header's middle column, after any search
box and before the theme controls, and draws a header-styled Share
button with a stacked, themed dialog (audience select, expiry input, wrapped
note, Cancel and a primary Request link). It follows the light and dark theme,
keeps the button focusable with `aria-disabled` and a visible reason while
sharing is unavailable or waiting on the agent, and shows the live URL with
Copy link and Stop sharing. On narrow screens the link and both actions
collapse to icons that keep the URL and action names as their accessible
names, so the site title still fits. Do not restyle it in `custom.css`; change
`share-client.js` instead. Any Starlight site, Hugo or Astro, can reuse the same
client with the same slot.

## Approve

When `<store>/reviewed-version.json` freezes a revision, the same client draws
an Approve button beside Share, named for that revision ("Approve revision 2").
It asks once to confirm, then posts the revision hash the page loaded with to
`POST /approve` on the Share port, which checks the owner cookie, Host, exact
owner Origin and a JSON body.
Approval is the owner's: the review port, which a tunnel reaches, answers
`/_review/approve` with 403. The server returns 201 and records the approval
only when the posted hash is the frozen one and every source file still has the
SHA-256 the freeze recorded, with no file added or removed. Otherwise it returns
409 with "Not approved. This page shows revision 2, but the specification has
changed since it was built. Reload when the new revision is served, then approve
that one." and records nothing, so an edit saved before the rebuild already
refuses. A freeze that lacks the mapping below is refused with its own 409,
"Not approved. The review freeze is incomplete: ...", naming the missing field.
A repeat click on an approved revision returns 200 with
`alreadyApproved`, and the button reads "Approved revision 2". `GET /status`
also returns `revision` and `approvals`.

The freeze, `<store>/reviewed-version.json`, records `version` (the full
revision hash), `displayRevision` ("Revision 2"), `reviewRound`, and
`sourceToBuild` with `sourceRoot` (the absolute path of the source folder) and
`files`, which maps the relative path of every file in that folder to
`{ "sha256": "<hex>" }`.

Approvals live in `<store>/approvals/index.json` as `{ schemaVersion: 1,
entries: [...] }`, each entry with its ID, the full revision hash in `version`,
`displayRevision`, `reviewRound`, `time`, `name`, `login` and `source: "page"`.
The bundled watcher wakes on them on every channel setting, and Spec Master
acknowledges each with an agent-flagged reply in the closing discussion. A page
approval and approval in chat are both valid; comments never approve.

## Code-review sites

The same template serves a code-review site. Set `params.kind: code-review` in
`hugo.yaml`; pages then render as a tab strip above the content (in page
weight order: Overview, Issues by area, Judgment calls, Journeys, What holds
up, History, Blog) instead of the left sidebar. The strip wraps on a phone.
Without `kind`, or with `kind: spec`, a site renders as a specification.

The findings record lives in `data/record.json`. These shortcodes read it:

- `{{< finding id="..." >}}`: one finding card.
- `{{< findings severity="issue" >}}` or `severity="judgment"`: every card of
  that severity, grouped by area with a heading per area.
- `{{< head-banner >}}`: the newer-head sentence when `newerHead` is set,
  otherwise nothing.
- `{{< findings-appendix >}}`: a compact list for the Blog page, each title
  linking to its card.

A card shows the title, area, "file, line N" or "General comment" with its
move note, the comment text, a state chip (Draft, "Posted, text matches",
"Posted text differs", "Stale, not posted." or "Not sent" with the reason) and
"Repeats an open thread" when the finding overlaps one. The finding ID is only
the card's DOM `id` and `data-finding`; it is never visible text. The card
also carries `data-body-sha256` (SHA-256 of the comment text as stored),
`data-post-as`, `data-file` and `data-line`. Each card is one commentable
block on the comment rail.

## Include and Post

The owner port (`SPEC_PORT + 1`, loopback only) serves the whole site with the
same comment and answer APIs as the review port, so the owner's own copy is a
full page. Every code-review page loads the client, with or without
`{{< share-button >}}`. On that origin, and only on pages with finding cards,
`share-client.js` adds an Include toggle to each draft card and a Post button
beside Share. The review port and any shared link never draw them. Post opens
a dialog with every included finding's line and full comment text, from every
tab (the tabs partial embeds the record's findings for this), Comment or
Request changes, the head sentence, Cancel and "Ask agent to post".

- `GET /posting` returns `{ included, status }`.
- `POST /include` with `{ id, included, bodySha256 }` stores
  `<store>/posting/included.json` and asks the agent for nothing.
- `POST /post` with `{ event, findings: [{ id, bodySha256 }] }` returns 400
  unless `event` is `COMMENT` or `REQUEST_CHANGES` and every listed finding is
  currently included with the same `bodySha256`. Otherwise it writes
  `<store>/share/request-<uuid>.json` with `id`, `action: "post"`, `event`,
  `findings`, `reviewedHead` (read from `data/record.json`), `time` and
  `draftVersion`, sets `<store>/posting/status.json` to
  `{ state: "requested", requestId, time }`, and returns 202. The agent posts
  and then writes `posted`, `partial` or `refused` with a `message` there; the
  page shows it.

Both POSTs check the Origin and a JSON body like Share and Approve.

## Extensions and creative direction sites

A site can add its own pages and API without copying `serve.mjs`. Set
`SPEC_EXTENSION` to a module that exports `createExtension({ store, dist,
dataDir, config })`, and `SPEC_EXTENSION_CONFIG` to a string passed to it
unchanged. The returned object names its `prefix` (such as `/_creative/`), its
`kind`, `selfAuthenticated(url)` for its own static assets and
`handle(req, res, url, { owner, write })`. The server decides identity first:
the owner and the agent on the owner port get `write`, reviewers get read
access, so a reviewer can comment on every page but never change the owner's
picks. `SPEC_DIST` and `SPEC_DATA` point the server at a site built outside
this folder. List the extension's styles and scripts under
`params.extension.styles` and `params.extension.scripts` in `hugo.yaml`; the
`custom/head-end.html` partial loads them on every page.

The Technical Demo creative direction wizard is such a site. Its launcher
(`~/.cohortex/creative-wizard/server.mjs`) writes one page per film decision,
builds it with these layouts through a second `hugo.yaml` passed after this
folder's (`--config "hugo.yaml,<site>/hugo.yaml"`) and serves it with
`creative.mjs` as the extension. `/status` reports `kind: creative-brief`,
Share works as on a specification, and Approve is hidden: the owner's Complete
and send to Technical Demo on the Summary page writes the brief and
`<store>/closed.json`, which closes the review.

## Figures

Pick each figure's form from what it has to show, not from habit: a share of a
whole is a donut, a comparison is bars on one scale, a trend is a line, and a
sequence, set of states, flow, timeline or branching history is a Mermaid
diagram. Animate only when the motion itself carries meaning (order, causality,
change over time); `build-animation` is for that case only.

- `{{< donut title="..." unit="s" >}}[{"label":"Build","value":360}, ...]{{< /donut >}}`
- `{{< bars title="..." unit="s" >}}[{"label":"Today","parts":[{"label":"Build","value":360}, ...]}, ...]{{< /bars >}}`
- `{{< line title="..." unit="ms" >}}{"x":["Mon","Tue"],"series":[{"label":"p95","values":[120,95]}]}{{< /line >}}`
- A fenced `mermaid` block (optional `{caption="..."}`) renders as a diagram in
  the light and dark themes and prints the light one; its source stays as the
  fallback if rendering fails. A drawing wider than its frame scrolls inside
  the frame and gets an "Open full size" button, which shows the whole drawing
  at its natural width, in the current theme, in a dialog on the same page
  (scrolls both ways, closes with Esc, Close or a click outside, and returns
  focus to the button). It never opens a new window, because embedded browser
  panels block them.

Optional fields on those forms:

- `bars` rows take `"group"` (a heading over consecutive rows with the same
  group, for grouped comparisons such as quality per option), `"faded": true`
  (a rejected or excluded option kept for comparison, hatched and dimmed) and
  `"note"` (a short reason beside the total).
- `line` takes `ceiling="..."` and `ceilingLabel="..."` for a dashed limit, and
  `slider="true"` with `sliderLabel="..."` and `at="N"` for a what-if input
  along the x axis. The readout for point `at` is rendered as text, so pages
  without JavaScript and print show it; print resets to that point.
- In a Mermaid flowchart, `:::added`, `:::changed`, `:::removed` and
  `:::excluded` (or `class X removed`) style nodes without a `classDef`; a
  diagram's own `classDef` of the same name wins.

Alternative views and detail:

- `{{< states label="..." >}}{{< state "Today" >}}...{{< /state >}}{{< state "Proposed" >}}...{{< /state >}}{{< /states >}}`
  shows one state at a time behind a segmented toggle (for example before and
  after on the architecture figure). Without JavaScript the states stack under
  their names; print shows every state. `#<id>-<state>` links open a state.
- `{{< disclose "How the 24 GB figure is derived" >}}...{{< /disclose >}}` puts
  tuning values, derivations and method behind a summary line; print expands it.
- `{{< verified-by "journey-slug" >}}` links a rule to the acceptance journey in
  `data/spec.json` that verifies it, using the journey's title. An unknown slug
  fails the build.
- A criterion in `data/spec.json` may set `rule` (the anchor id of the rule it
  checks, such as a heading id) and `ruleTitle` (its readable name). The
  acceptance card then shows "Checks <ruleTitle>" linking back to that rule, so
  acceptance stays a short summary instead of restating the rule. Both are
  optional; criteria without them render unchanged.

Tab panels print one after another, each under its tab name.

All of them colour from the spec tokens and print every value as text.

## Build and serve

```
npm ci
npm run build
SPEC_PORT=<port> SPEC_STORE=<feedback store> SPEC_REVIEWER_LOGIN=<login> SPEC_REVIEWER_NAME=<name> node serve.mjs
```

On Windows PowerShell set the variables with `$env:SPEC_PORT = '<port>'` and so on.
The Share helper listens on `SPEC_PORT + 1`. When that port is taken (for example
by another spec site served on the next port), set `SPEC_SHARE_PORT=<port>` and
the same value as `params.sharePort` in `hugo.yaml`, then rebuild.
`npm ci` must run before Hugo, with real `node_modules` (not a directory
junction), because Hugo's `js.Build` bundles the annotations client and its
`micromark` imports. `hugo-extended` is pinned exactly in `package.json`.
Delete `public`, `resources` and `node_modules` before copying the template.
Keep `THIRD_PARTY_NOTICES.md` in every copy.
