---
name: basic-memory-migration
description: Move Basic Memory notes that agents still read into Hindsight banks, once, when the user asks. Use after Cohortex replaced Basic Memory with Hindsight and the note folders remain on disk.
---

# Basic Memory migration

Em dashes are banned from all output. Use commas, colons, periods, or parentheses instead.

Run this only when the user asks. Confirm the source projects and destination banks with the user before the first write.

## Access

Use only the Cohortex-installed `hindsight` MCP registration. Do not stop, repair or query the server or its database another way. Never save credentials, tokens, private keys or secret environment values: leave a note's secret out of its content and report that you did. If its tools are missing or cannot connect, run `node ~/.cohortex/memory/memory-launcher.mjs start` once and retry. If they still fail, report the failure and what was not done.

Basic Memory's note folders are plain Markdown files on disk. Their locations are the `projects` entries in `~/.basic-memory/config.json`. Read them with ordinary file tools. Never edit, move or delete them: after migration they are the archive.

## Destinations

A project that belongs to a repository goes to that repository's bank, named the way the installed memory rule names it. User preferences, host and environment guidance and other non-repository knowledge go to `global`. Ask the user about any project whose destination is unclear, and about projects that should not move at all (test fixtures, other people's work). Never move one repository's content into another repository's bank or into `global`.

## What moves

Move only what agents read:

- Distilled decisions, root causes, failed approaches, risks, preferences, host and environment guidance and project context.
- Each session's latest checkpoint, at any age.

Leave on disk:

- Raw source records (verbatim session slices, often tagged `source-record`).
- Superseded checkpoints and earlier revisions.
- Capture bookkeeping: indexes, queue or receipt notes, coverage logs.
- Notes about the removed Basic Memory tooling, its queue proxy and its MCP rules.
- Per-project copies of a routing table.
- Notes filed under the wrong project, and profiles of other people.

Select by folder, by revision suffix in the title and by session key, not by note type: most notes are typed plain `note`. A note with appended updates moves as its latest section; an item kept as numbered revisions moves as its latest revision. When the only current statement of a decision sits in an old checkpoint or a misfiled note, move that statement as its own document rather than leaving it behind.

When a bank already has a canonical `topic:<slug>` document for a note's subject, merge the note's current statements into that topic document as the `cohortex-memory-capture` skill describes, instead of retaining a separate copy.

Before writing, list the selection per project with counts of what moves and what stays, and give the user that list.

## How each note moves

Process notes oldest first. For each selected note call `retain` with:

- `bank_id`: the destination bank.
- `document_id`: `bm:<project>:<permalink>`, so a rerun replaces the document instead of duplicating it.
- `content`: the note's title and body (its latest section or revision), with its links kept as written.
- `timestamp`: the note's own time as a full ISO 8601 timestamp with its zone, never a bare date. The note's recorded date is its frontmatter date, or else the date in its title, permalink or file name. Take the time, in this order, from a frontmatter field recording when the note was written (`captured_at`, `capture_time` or `created`, not a source cutoff or merge time), a time in the file name (`20261123T101703Z` as written; a time without a zone, such as `r184220` or `2026-11-04 2156`, read as local time or UTC on the named date or either neighboring date, taking the latest reading that is not after the file's modified time and no more than six hours before it, and local time on the named date when none qualifies), then the file's modified time when it falls on the recorded date in UTC or in local time. When only the date is known, use 12:00 local time on that date plus the note's revision number in minutes. A note with no recorded date takes its file's modified time. Report both of these last two cases as approximate.
- `tags`: the note's own tags, `kind:` from its type or folder (`kind:checkpoint` for checkpoints, tagged also with `repo:<bank>`, `session:<id>` and `branch:<name>` when the note records them), and `source:basic-memory`.
- `metadata`: `source_path` (the file's path relative to the project root) and `sha256` (of the file's bytes).

`retain` returns an operation ID; do not resubmit it. Track the IDs, and when a batch finishes check `get_operation` for each failure.

## After migration

Write `migration-manifest.md` at the root of each source project's folder. It lists every note that stayed on disk with its reason, and every moved note with its document ID. This is the one file migration writes there.

Report per project: notes moved, notes left with their reasons, failed operations and their errors, and any note whose operation completed but yielded no facts (`get_document` shows no memory units). A note that yielded nothing is a loss to report, not to hide. List the notes whose time is approximate.
