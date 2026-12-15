---
name: rulesync-publishing
description: Use when maintaining or reinstalling Cohortex agents, skills, or rules from this checkout with Rulesync. Preserve existing agent and rule registrations during a selective publish.
---

# Publish from a Cohortex checkout

For a repository-only skill, put `SKILL.md` under `.github/skills/<name>/` and stop there. The publisher stages skills from the top-level `skills/` tree, which is also on the npm package allowlist. Use that tree for skills intended for installed users. A repository-only change does not require a global publish or an npm release.

## Update the global package

Verify that the package content matches the intended merged revision and preserve unrelated checkout work. From that checkout, run `npm pack --ignore-scripts --pack-destination <artifact-directory>`, then `npm install --global <tarball>`. Keep the tarball outside the checkout. This updates the global package and its pinned dependencies, not the npm registry. It needs no checkout dependency installation, copied runtime or dependency links.

Locate the installed package with `npm root --global` and compare its changed content and publisher modules with the merged sources. Package versions alone do not establish which revision is installed.

## Refresh content

1. Confirm the selected agents and native destinations are authorized. Back up affected native files and registrations outside the checkout. Preserve custom content, unselected Poolside agent definitions, and the ordered MiMoCode and OpenCode `instructions` entries, including duplicates. Reconcile local edits to selected content before overwriting it.
2. Use the globally installed package's existing exports in a one-off Node invocation. Prepare explicit `agents`, `memory`, `readside` and `dashboard: false` options for `publish(options, temporary)` from `lib/publish.js`. The installed package supplies both code and content. `memory` selects bundled content, not service setup. Publishing includes all bundled skills except conditional memory content, not just skills associated with the selected agents.
3. Before publishing, stage the same selection with the installed `stageRulesync` from `lib/content.js`. Use the installed `lib/run.js` to preview the publisher's Rulesync invocations with `--dry-run`, retaining their target, feature and input-root arguments. Do not call `publish` as a preview. Rulesync's preview excludes Cohortex's registration restoration, so verify preserved registrations after publishing.
4. Publish, then read the native artifacts and registrations back against the source and saved inventory. Allow formatting differences, not content loss. On failure, retain the error and backups, restore displaced custom content, and recover only the affected target and feature. Remove temporary staging after verification.
5. When the refresh includes the Technical Demo wizard and `wizard/data` changed, also run the installed `installOpenMotion` from `lib/openmotion.js`. `publish` only copies the wizard files. The catalog searches the library's `items.jsonl`, which only that function rebuilds from the shipped classification. Confirm with a catalog search that the changed items appear.

Do not invoke `bin/cohortex.js` for a content refresh: it also installs tools and sets up memory. Do not add a maintenance command or script. Do not run tool, memory-service, dashboard or hook setup unless separately requested. Report the installed source revision and native readback result.
