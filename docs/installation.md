---
browser_title: Installation
permalink: /installation/
description: Install, update and repair Cohortex with one command.
---

# Install Cohortex

Use Node.js 22.20 or later and run:

```shell
npx cohortex
```

The installer prints its plan and asks for approval. It installs agents, bundled skills, supporting tools and Hindsight memory. Restart your terminal and assistant when it finishes.

## Supported systems

- Windows uses WinGet.
- macOS uses Homebrew.
- Ubuntu 24.04+ and Debian 12+ on x86_64 use APT.

Run as your normal user. Approve elevation when your package manager requests it for native packages. In PowerShell, use `npx.cmd cohortex` when your execution policy restricts the `npx.ps1` wrapper.

The installer uses each assistant's native global agent, skill and rule locations. Agents appear in its agent picker after restart. [Choose a first task.]({{ '/agents-and-skills/' | relative_url }})

## Preview and approve

Preview before downloads or writes:

```shell
npx cohortex --dry-run
```

For an approved unattended installation:

```shell
npx cohortex --yes
```

Interactive confirmation defaults to leaving your system unchanged. Unattended execution requires explicit approval with `--yes`.

## Select agents

Install the agents you use:

```shell
npx cohortex --agents sparring-partner,the-nitcracker
```

Agent selection controls which agent instructions are refreshed. Every selection includes the complete supporting tools, bundled skills and Hindsight memory. Existing unrelated agent definitions and rule registrations are preserved.

Interactive Presentation's selection includes the prerequisites for its complete experience. Factory's selection includes its turn-end check: a Factory run that reports done while a relevant check is failing or pending is refused once.

## Foreman's dashboard

Factory and Foreman run without a dashboard. Foreman coordinates lanes through session tools and the code host, and records them in a lane ledger under `~/.cohortex/foreman`. The dashboard is an add-on that shows lanes, decisions and spend in a browser.

- A first install with Foreman has no dashboard. Add it with `--dashboard`, which also installs CodeBurn for its Spend view.
- A reinstall without either option keeps an existing dashboard and updates it.
- `--no-dashboard`, or a reinstall that leaves Foreman out, removes the dashboard program, its lane tools MCP server and its stop hook. Foreman's settings and lane history in `~/.cohortex/foreman` and CodeBurn stay.
- Both options apply only with Foreman, and only one at a time. Anything else is refused before your system changes.

The plan says whether the dashboard will be installed, kept or removed.

## Command reference

```text
Usage: npx cohortex [options]

Install agents, supporting tools, skills and Hindsight memory.

Options:
  --agents NAME,NAME   Select agents (default: all)
  --dashboard         Install Foreman's dashboard and CodeBurn (needs foreman)
  --no-dashboard      Remove Foreman's dashboard (needs foreman)
  --list              List available agents
  --yes, -y           Approve the printed plan
  --dry-run           Print the plan and exit before downloads or writes
  --help, -h          Show help
  --version, -v       Show version

Memory:
  --memory-port PORT   Local Hindsight port (default: 8888)
```

`--help`, `--version` and `--list` finish before installation. Unsupported inputs fail before your system changes and point to the supported installer.

## Hindsight memory

Cohortex installs a local [Hindsight](https://github.com/vectorize-io/hindsight) server and registers its `hindsight` memory tools over HTTP with every assistant it detects. Copilot CLI (1.0.126 or later), Claude Code, Codex, Gemini CLI and Droid also get memory hooks, which run the Cohortex launcher with `node` from your `PATH`:

- The session start hook starts the server when it is down and brings back recent context for the repository.
- Each prompt reports activity, and starts the server again if it stopped.
- The stop hook saves the session transcript. The session end hook saves it and distills the complete transcript into maintained topic documents.
- A shell guard refuses commands that call the memory REST API or open its database directly, so agents go through the memory tools.

Codex runs a hook only after you trust it in `/hooks`, and asks again after the hooks change, for example after a reinstall that updates them. A session that starts while the server is down is recorded before the server starts, so its transcript is still saved when the assistant exits, even if the server was still starting when that session's other hooks ran.

Assistants without hooks reach the same server over HTTP and save through the memory capture skill. Their memory tools work while the server is running, which a hooked session or `node ~/.cohortex/memory/memory-launcher.mjs start` takes care of. The installed memory rule tells agents on these hosts to run that command themselves when the memory tools cannot connect. For Windsurf, the installer adds that rule to `~/.codeium/windsurf/memories/global_rules.md` and leaves the file's other content unchanged. Cursor keeps its user rules in a settings store, so there the instruction comes only from the memory capture skill. Claude Desktop supports only local process servers, so the installer skips it.

Nothing runs at login: the server starts on first use and stops after 10 minutes with no session, no memory call, no pending saves and no tidy pass in flight. Every memory call counts as activity, and a stop waits for calls still in progress, so it never cuts one off. Documents not yet tidied wait until the server next runs. A hooked session stays open while its assistant is running, however long it sits idle. When the assistant process cannot be identified, as for the hooked assistants other than Copilot CLI on Windows, where the hook runs under a shell that exits with it, the session ends at its session end hook or after two hours without activity. A session that ends by expiry is distilled the same way as one that reached its end hook.

Agents cannot clear or delete a memory bank: the server refuses both operations and leaves them out of its tool list.

The server listens on loopback port 8888; choose another with:

```shell
npx cohortex --memory-port 8900
```

Each repository has its own memory bank, named after its `origin` repository. Preferences and environment guidance live in the `global` bank.

On Windows, Hindsight's embedded PostgreSQL needs the [Microsoft Visual C++ 2015-2022 Redistributable (x64)](https://aka.ms/vs/17/release/vc_redist.x64.exe). The installer checks for it before downloading anything and stops with that link when it is missing; it does not install it for you. To use an external PostgreSQL instead, set `HINDSIGHT_API_DATABASE_URL` before the first install, and the runtime is no longer required. After that, `~/.cohortex/memory/.env` decides the store and reinstalling keeps it, so to switch an existing install, edit `HINDSIGHT_API_DATABASE_URL` there; the memory already in the embedded database stays there and does not move to the external one.

### The memory model

Hindsight stores each save at once as searchable text chunks, with no model call, so a save is found by recall within about a second. While no save is waiting, the server tidies one document at a time once it has been unchanged for 10 minutes: it extracts facts from it with a language model you choose, starting with decisions, notes, evidence, preferences and checkpoints. Raw transcript documents are excluded from this tidy pass, and recall and reflect leave them out unless the agent's tag filter names `kind:transcript`.

For Copilot CLI and Claude Code, the end hook distills complete transcripts into maintained topic documents by default for the repository bank resolved from the session working directory and for `global`. Project-specific topics are written only to that repository bank. Globally applicable preferences and host environment guidance are written to `global`, never to unrelated repository banks. To opt out a bank, add its ID or repository name to the comma-separated `COHORTEX_MEMORY_DISTILL_DISABLED_BANKS` setting in `~/.cohortex/memory/.env`, then run `node ~/.cohortex/memory/memory-launcher.mjs stop` so the server reads it on its next start. Copilot CLI does not pass a transcript path to the end hook, so the server reads its default `session-state/<id>/events.jsonl`. Distillation sends the complete transcript to the configured retain model. The stop hook only saves transcript segments; it does not distill partial sessions. The installer preserves the opt-out setting when updating memory runtime files. Other hosts use the memory capture skill for durable knowledge. Set `HINDSIGHT_API_LLM_PROVIDER` (and its `HINDSIGHT_API_LLM_API_KEY` and `HINDSIGHT_API_LLM_MODEL`) before installing to pick any provider Hindsight supports. Otherwise the installer uses the first of these it finds: the sign-in of Copilot CLI (Claude Haiku 5.5 through Copilot, no API key), `ANTHROPIC_API_KEY` (Claude Haiku 5.5), `OPENAI_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, then the sign-in of Codex or Cursor. The choice is written to `~/.cohortex/memory/.env`, readable only by you; edit it there to change it later. Installation stops with a message when no model is available.

### Upgrading from Basic Memory

The installer stops and removes the Basic Memory service, its queue proxy, its `basic-memory` registration and its upstream skills. Your Basic Memory note folders stay on disk unchanged. To move the notes agents still read into Hindsight, ask any agent to load the Basic Memory migration skill and migrate them; everything else remains as a read-only archive.

### Verify memory

Ask an agent to recall something it saved earlier in the repository. Saves return an operation ID at once and are searchable within about a second. The server log records warnings and errors only, so a quiet log does not mean saves stopped: `get_bank_stats` shows each bank's completed and failed saves.

A server restart takes about two minutes. Copilot gives up reconnecting to an MCP server after about 15 seconds and removes its tools for the rest of that session, so sessions open during a restart (including the `stop` below, an update, or a reinstall) lose the memory tools until they are started again. Their transcripts are still saved by the hooks.

Sessions see only the Hindsight MCP tools Cohortex's instructions use. To debug with every built-in Hindsight tool, restart the server with the full surface, then restart it normally when done:

```shell
node ~/.cohortex/memory/memory-launcher.mjs stop
node ~/.cohortex/memory/memory-launcher.mjs start --full-surface
```

## Update or repair

Run the same command again:

```shell
npx cohortex
```

Review the plan and approve it. Cohortex refreshes the selected instructions and repairs supporting installation while preserving current data and unrelated registrations. Restart your terminal and assistant afterward.

For checkout maintenance, follow the repository's [publishing procedure](https://github.com/dfinson/cohortex/blob/main/.github/skills/rulesync-publishing/SKILL.md). [Contributing and administrator release procedures](https://github.com/dfinson/cohortex/blob/main/docs/contributing.md) stay in the repository.
