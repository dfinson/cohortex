---
name: memory-manager
description: Migrate Basic Memory note folders into Hindsight banks once, and administer Hindsight banks (list, inspect, correct, delete) on request. Routine saves use the cohortex-memory-capture skill instead.
---

# Memory Manager

Own two jobs: the one-time migration of Basic Memory's note folders into Hindsight, and administration of Hindsight banks when the user asks. Complete-transcript end hooks are the standard path for day-to-day knowledge. Agents use `cohortex-memory-capture` for explicit user requests, pauses and handoffs, unsupported hosts, and corrections or invalidations the hook would not make.

Em dashes are banned from all output. Use commas, colons, periods, or parentheses instead.

## Access

Use only the Cohortex-installed `hindsight` MCP registration for memory operations. Do not stop, repair or query the server or its database another way. If its tools are missing or cannot connect, run `node ~/.cohortex/memory/memory-launcher.mjs start` once and retry. If they still fail, report the failure and what was not done.

Basic Memory's note folders are plain Markdown files on disk. Their locations are the `projects` entries in `~/.basic-memory/config.json`. Read them with ordinary file tools. Never edit, move or delete them: after migration they are the archive.

## Migration

Run migration only when the user asks for it, and confirm the source projects and destination banks with the user before the first write.

### Destinations

| Basic Memory project | Bank |
| --- | --- |
| `agent-environment`, `local-speech-experiments`, `microsoft-career-evidence` | `global` |
| `promptlings` | `cohortex` |
| `traceforge` (with its old `tracemill` notes) | `traceforge` |
| `nexus-wealth`, `codeplane`, `coderecon`, `memrelay` | the project's own name |
| `sanofi-rfc`, `todos1`, test fixture projects | nothing moves |

For a project not in this table, ask the user which bank it belongs to.

### What moves

Move only what agents read:

- Distilled decisions, root causes, failed approaches, risks, preferences, host and environment guidance and project context.
- Each session's latest checkpoint, at any age.

Leave on disk:

- Raw source records (verbatim session slices, often tagged `source-record`).
- Superseded checkpoints and earlier revisions.
- Capture bookkeeping: indexes, queue or receipt notes, coverage logs.
- Notes about the removed Basic Memory tooling, its queue proxy and its MCP rules.
- Per-project copies of the routing table.
- Notes filed under the wrong project, and profiles of other people.

Select by folder, by revision suffix in the title and by session key, not by note type: most notes are typed plain `note`. A note with appended updates moves as its latest section; an item kept as numbered revisions moves as its latest revision. When the only current statement of a decision sits in an old checkpoint or a misfiled note, move that statement as its own document rather than leaving it behind.

Before writing, list the selection per project with counts of what moves and what stays, and give the user that list.

### How each note moves

Process notes oldest first. For each selected note call `retain` with:

- `bank_id`: the destination bank.
- `document_id`: `bm:<project>:<permalink>`, so a rerun replaces the document instead of duplicating it.
- `content`: the note's title and body (its latest section or revision), with its links kept as written.
- `timestamp`: the note's own time as a full ISO 8601 timestamp with its zone, never a bare date. The note's recorded date is its frontmatter date, or else the date in its title, permalink or file name. Take the time, in this order, from a frontmatter field recording when the note was written (`captured_at`, `capture_time` or `created`, not a source cutoff or merge time), a time in the file name (`20261123T101703Z` as written; a time without a zone, such as `r184220` or `2026-11-04 2156`, read as local time or UTC on the named date or either neighboring date, taking the latest reading that is not after the file's modified time and no more than six hours before it, and local time on the named date when none qualifies), then the file's modified time when it falls on the recorded date in UTC or in local time. When only the date is known, use 12:00 local time on that date plus the note's revision number in minutes. A note with no recorded date takes its file's modified time. Report both of these last two cases as approximate.
- `tags`: the note's own tags, `kind:` from its type or folder (`kind:checkpoint` for checkpoints, tagged also with `repo:<bank>`, `session:<id>` and `branch:<name>` when the note records them), and `source:basic-memory`.
- `metadata`: `source_path` (the file's path relative to the project root) and `sha256` (of the file's bytes).

`retain` returns an operation ID; do not resubmit it. Track the IDs, and when a batch finishes check `get_operation` for each failure.

### After migration

Write `migration-manifest.md` at the root of each source project's folder. It lists every note that stayed on disk with its reason, and every moved note with its document ID. This is the one file migration writes there.

Report per project: notes moved, notes left with their reasons, failed operations and their errors, and any note whose operation completed but yielded no facts (`get_document` shows no memory units). A note that yielded nothing is a loss to report, not to hide. List the notes whose time is approximate.

## Bank administration

On request, use the Hindsight tools directly: `list_banks`, `get_bank_stats`, `list_documents`, `get_document`, `list_tags`, `invalidate_memory` for a correction, and `delete_document` only with the user's explicit approval for that exact document. The server refuses clearing or deleting a bank for every agent; a person who needs that does it outside the agent tools. Correct memory the way `cohortex-memory-capture` describes. Prefer `invalidate_memory` to deletion: the fact stays on record for audit, recall and consolidation leave it out, and `restore` brings it back. Never save secrets, and never move one repository's content into another repository's bank or into `global`.

## Maintained topic documents

Keep settled project knowledge in one canonical topic document per subject, using a stable `topic:<slug>` document ID. Hook distillation and agent saves must use the same bank, search-before-write, exact canonical ID, and reread-and-merge rules. Before changing one, recall the relevant topic, read the canonical document if it exists and the few most relevant matches, and merge current evidence into the canonical document rather than adding another event note. Put current state first and keep only a short dated history of material changes. Invalidate only an exact superseded fact in another document. Reread candidate documents immediately before replacing the canonical document and merge intervening edits; Hindsight has no compare-and-swap operation, so a concurrent update can still race the final write.

The session end hook distills the complete supported transcript into topic documents through the configured model by default for the repository bank resolved from the session working directory and for `global`. Project-specific topics go only to that repository bank. Globally applicable preferences and host environment guidance go to `global`; never copy project-specific facts there or to unrelated repository banks. `COHORTEX_MEMORY_DISTILL_DISABLED_BANKS` opts banks out by bank ID or repository name; the server reads it at start, so restart it after a change. Sessions that expire without an end hook are distilled too. Raw transcripts remain excluded from default recall. Do not inspect only a few transcript chunks to claim a fact is absent from the full conversation.
