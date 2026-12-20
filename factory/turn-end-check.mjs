#!/usr/bin/env node
// Factory's turn-end check for Copilot CLI (agentStop) and Claude Code (Stop). A Factory run whose record says it is done
// may not end its turn while a relevant check on its open pull request fails or is still running (every check when the
// run named none). The first such turn is refused and the next one ends. A session with no run record, or any error,
// ends the turn normally: the check prints nothing and exits 0.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";

const REFUSAL_WINDOW_MS = 30 * 60 * 1000;
const FAILED = new Set(["FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE"]);
const PENDING = new Set(["PENDING", "EXPECTED", "QUEUED", "IN_PROGRESS", "WAITING", "REQUESTED"]);

async function readInput() {
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  return text.trim() ? JSON.parse(text) : {};
}

const git = (cwd, args) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"] }).trim();

// The run record lives at ~/.cohortex/factory/runs/<owner>/<repo>/<branch>.json, or local/<folder> without an origin.
function recordPath(cwd) {
  const branch = git(cwd, ["branch", "--show-current"]);
  if (!branch) return null;
  let owner = "local";
  let repo = basename(git(cwd, ["rev-parse", "--show-toplevel"]));
  try {
    const match = git(cwd, ["remote", "get-url", "origin"]).replace(/\.git$/, "").match(/[:/]([^/:]+)\/([^/]+)$/);
    if (match) [, owner, repo] = match;
  } catch {}
  return join(homedir(), ".cohortex", "factory", "runs", owner, repo, ...branch.split("/")) + ".json";
}

const checkName = (check) => String(check?.name ?? check?.context ?? "");

function checkState(check) {
  if (check?.__typename === "StatusContext") {
    const state = String(check.state ?? "").toUpperCase();
    return FAILED.has(state) ? "failed" : PENDING.has(state) ? "pending" : "passed";
  }
  if (String(check?.status ?? "").toUpperCase() !== "COMPLETED") return "pending";
  return FAILED.has(String(check?.conclusion ?? "").toUpperCase()) ? "failed" : "passed";
}

async function main() {
  const input = await readInput();
  if (input.stop_hook_active === true || input.stopHookActive === true) return;
  const cwd = input.cwd ?? process.cwd();
  const path = recordPath(cwd);
  if (!path || !existsSync(path)) return;
  const record = JSON.parse(readFileSync(path, "utf8"));
  if (!(record.stage === "done" || record.reportedDone === true) || !record.pr) return;

  // Refuse once, then let the next turn end, so a run cannot loop on checks it does not own.
  const refused = `${path}.refused`;
  if (existsSync(refused)) {
    const recent = Date.now() - statSync(refused).mtimeMs < REFUSAL_WINDOW_MS;
    rmSync(refused, { force: true });
    if (recent) return;
  }

  const pr = JSON.parse(execFileSync("gh", ["pr", "view", String(record.pr), "--json", "state,url,statusCheckRollup"],
    { cwd, encoding: "utf8", timeout: 8000, stdio: ["ignore", "pipe", "ignore"] }));
  if (String(pr.state).toUpperCase() !== "OPEN") return;
  const wanted = Array.isArray(record.relevantChecks) ? record.relevantChecks.map((item) => String(item).toLowerCase()).filter(Boolean) : [];
  const checks = (pr.statusCheckRollup ?? [])
    .filter((check) => !wanted.length || wanted.some((want) => checkName(check).toLowerCase().includes(want)));
  const failing = checks.filter((check) => checkState(check) === "failed").map(checkName);
  const running = checks.filter((check) => checkState(check) === "pending").map(checkName);
  if (!failing.length && !running.length) return;

  writeFileSync(refused, `${new Date().toISOString()}\n`);
  const named = [failing.length ? ` Failing: ${failing.join(", ")}.` : "", running.length ? ` Running: ${running.join(", ")}.` : ""].join("");
  const reason = `The Factory run on this branch reports done, but pull request ${pr.url ?? record.pr} has ${failing.length} failing and ` +
    `${running.length} pending ${wanted.length ? "relevant " : ""}checks.${named} Fix the failures or keep holding the pull request, then report again.`;
  await new Promise((done) => process.stdout.write(JSON.stringify({ decision: "block", reason }), done));
}

main().catch(() => {}).finally(() => process.exit(0));
