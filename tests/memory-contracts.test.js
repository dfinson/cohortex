import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { packageRoot, readSideRule, stageRulesync, withTargets } from "../lib/content.js";

const read = (...parts) => readFileSync(join(packageRoot, ...parts), "utf8").replace(/\r\n/g, "\n");
const skillPath = ["skills", "cohortex-memory-capture", "SKILL.md"];
const managerPath = ["agents", "context", "memory-manager.agent.md"];

test("memory manager, capture skill and read-side rule survive publication staging", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "cohortex-memory-contracts-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  stageRulesync(directory, { agents: ["memory-manager"], includeMemory: true, readSide: true });

  assert.equal(readFileSync(join(directory, "subagents", "memory-manager.md"), "utf8"),
    withTargets(read(...managerPath), "memory-manager"));
  assert.equal(readFileSync(join(directory, ...skillPath), "utf8"),
    withTargets(read(...skillPath), "cohortex-memory-capture"));
  assert.equal(readFileSync(join(directory, "rules", "cohortex-memory.md"), "utf8"), readSideRule());
  assert.equal(readFileSync(join(directory, "claudecode", "rules", "cohortex-memory.md"), "utf8"), readSideRule());
});
