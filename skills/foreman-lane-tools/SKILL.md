---
name: "foreman-lane-tools"
description: "Mirror a Factory run to the Foreman dashboard through the foreman-lane-tools MCP server: report kinds, review sites, phases, decisions, holding and repair reports. Load only from a Factory session whose kickoff names a lane identity and that has the report, state and hold tools."
---

# Foreman lane tools

Factory loads this skill only when Foreman launched the run and the session has the Foreman lane tools (`report`, `state` and `hold`). The tools mirror the run on the dashboard. They never replace Factory's run record or the host's channel for decisions, and they change no Factory rule.

Em dashes are banned from all output. Use commas, colons, semicolons, periods, or parentheses instead.

## Reporting

The kickoff names your lane identity. Pass it on every call. The report kinds are `phase`, `decision`, `recovery`, `applied`, `subagent`, `repair`, `completion` and `ended`; any other kind (for example `progress`) is refused.

- **What you are doing.** Add `doing`, one short sentence on the current step, to any report; the board shows the latest one on the lane. Put Factory's sizing verdict line there when you state it.
- **Branch, pull request and parent.** Add `branch` once the lane's branch exists, `pr` (its number or link) with the `PR open` phase, and `parent` (the parent work item, for example `#12`) when the item has one. Add `relevantChecks` once the pull request's checks are listed (Factory's **Relevant checks**). The dashboard reads the merge of that pull request from the code host and marks the lane merged and verified; never report a merge yourself.
- **Review sites.** Add `sites` to a report whenever the review sites this run serves change: a list with one entry per site, each with `kind` (`spec` or `code-review`), `title`, `address` (the review port), `ownerAddress` (the complete private launch link from the store's `owner-url`, not the bare owner port), `revision` (for example `Revision 3` or `Review round 2`), `state` and `counts` (`waiting` comments, and for a code review also `included`, `posted` and `stale`). Both addresses are loopback. A specification's `state` is `open` while its review is open and `approved` once approved; a code review's states are listed in The Nitcracker's review site section. The latest list replaces the previous one, so report `sites: []` once every site is taken down. The dashboard's Reviews panel shows only the sites lanes report.
- **Phases.** Call `report` with kind `phase` when each stage starts: `Specify`, `Review spec`, `Implement`, `Spar`, `PR open` and `Done`. Include `attempt` (1 for the first try, one more for each repair round), the specification `revision` you are working from, and `testing` (true while checks or journeys run). Report `PR open` once the pull requests open, with the pull request's state in `doing`, keep it while you hold them, and report it again as soon as a repair round's push is done. Holding is not a recovery. Report `Done` only once Factory sets `stage` to `done`.
- **Decisions.** After stating a decision in the host's channel, mirror it: call `report` with kind `decision` and every field the Inbox shows: `question`, `why`, `recommendation`, `reasoning`, `alternatives` (each with `option` and `consequence`), `links` (the served specification, preview, pull request or evidence), `attempt`, `dependencies` (an empty list when there are none), `binds` (`kind`, `revision` and `attempt` the answer applies to) and `category` (`judgment`, `authorization` or `outside`), plus `needs` for an `outside` decision. For a specification approval, also add `specNote`: the review's state in one short phrase, such as `3 comments, all answered, awaiting user approval`. A report that answers "Report refused. Add: ..." is missing fields: add them and report again in the same turn.
- **Other reports.** Report `recovery` when a step fails and you retry it (`attempts`, `what` failed, the `fix` you are trying, and `needs: "outside"` when only something outside the run can fix it), `subagent` when you delegate (`who` and `what`), `completion` when the run's result is ready, and `ended` when the run stops for good.
- **Repair rounds.** Before each repair round on a review or CI finding, report kind `repair` with its `finding` ID, or its `file` and `rule`. The dashboard refuses a third round on the same finding, matching Factory's bounded repair rule.
- **Stop hook.** The dashboard's stop hook applies the same rule as Factory's turn-end check to a lane that has reported `completion` or `Done`.

## Holding

With the lane tools, `hold` wakes you instead of Factory's session automation. After a decision report, and while you hold pull requests, call `hold`. It is one blocking call that sends a progress notice every 25 seconds and returns only on the user's decision, a message from the user, or a real change in the lane's state: checks, conflicts, review threads or the pull request falling behind its base where the provider reports that. Pass the `signature` it returns back as `since` on the next hold, and on `waitAgain` hold again. A decision wait has no timeout and no default.

A dashboard answer reaches you only through `hold`, so hold after every step that waits on one, including after you resume or message a background subagent. Before each new hold, answer any message from the user or Foreman. A cancelled hold means the user typed into this session; their message takes over as usual. A hold that returns a `message` carries text the user typed on your lane's page of the dashboard: treat it exactly as if the user had typed it in this session, answer it here (the page shows this session's answer), then hold again.

Apply a returned decision only when its `revision` and `attempt` match the work it binds; otherwise do not apply it, and report a fresh decision for the current revision. After applying one, call `report` with kind `applied` and the decision's `id`.

If the lane tools are missing or stop answering, say so once in the session and carry on from Factory's run record.
