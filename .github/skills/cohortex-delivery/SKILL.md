---
name: cohortex-delivery
description: Use when explicitly asked to take a Cohortex change through to merge and local reinstall. Factory runs the stages and gates; this skill only adds the repository's own steps after them. Repository-only maintenance flow.
---

# Deliver a Cohortex change

Factory runs the stages and gates for a Cohortex change: specification, approval, implementation, Sparring Partner review, the pull request and CI. Follow Factory for each of them. This skill only adds the steps below, which belong to this repository, and never restates or overrides a Factory stage or gate. It belongs only to this repository and must not be staged into the published skill bundle.

## Repository rules for implementation

Cohortex delivers Markdown agents and skills: do not create scripts or tests unless explicitly requested. Put repository-only skills under `.github/skills/`, where they stay unpublished.

## Admin merge

Admin merge requires an explicit user request for this run. Invoking the skill alone grants no merge, bypass or installation authority. Check the live PR state, head SHA, CI and review threads immediately before merging. Do not use admin authority to skip Factory's review or CI gates. Use the repository's supported merge method with an exact-head guard, for example `gh pr merge NUMBER --squash --admin --match-head-commit HEAD_SHA` when squash is supported. Read the PR back and verify it is merged.

## Reinstall

Load `rulesync-publishing` before any local reinstall and follow its dependency preflight, inventory, recovery, content-only preview and readback procedure. Refresh from the verified merged source without overwriting unrelated work. Missing checkout dependencies do not require installation: reuse compatible installed Cohortex private dependencies only after the skill's exact-version and runtime-resolution checks, while running merged publisher code from disposable external staging. If neither dependency tree is compatible, report the specific mismatch without installing dependencies or writing native content.

Preserve existing agent definitions, custom content and ordered rule registrations. A repository-only skill stays in this checkout and is not globally published. A content-only refresh does not invoke the full installer, supporting tool installation, memory-service setup, dashboards or hook registration. Do not substitute an npm release or wider setup for the authorized refresh.

Read installed changed artifacts back against the merged sources. Report the verified merge and installation result, plus any specific unfinished acceptance criterion.

Em dashes are banned from all output. Use commas, colons, periods or parentheses instead.
