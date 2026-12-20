import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { assembleContext } from "../src/context.js";
import type { Task } from "../src/schema.js";

function project(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "agentgraph context "));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function task(id: string, parent_ids: string[] = []): Task {
  return {
    id, title: `Title ${id}`, parent_ids, runner: "codex", status: "planned",
    branch: `feat/${id}`, worktree: `../wt-${id}`,
    spec: `Spec for ${id}`, checklist: `- [ ] Check ${id}`, handoff: `Result for ${id}`,
    progress: { completed: 0, total: 1 },
  };
}

test("includes only rules, current task instructions and direct handoffs in declaration order", (t) => {
  const root = project(t);
  writeFileSync(join(root, "CLAUDE.md"), "Use TypeScript");
  writeFileSync(join(root, "AGENTS.md"), "Use Git");
  const child = task("child", ["b", "a"]);
  const tasks = [task("old"), task("a", ["old"]), task("b"), task("peer"), child];
  assert.equal(assembleContext(root, tasks, child), [
    "# Project rules (AGENTS.md)", "Use Git", "# Project rules (CLAUDE.md)", "Use TypeScript",
    "# Task child — Title child", "## Spec", "Spec for child", "## Checklist", "- [ ] Check child",
    "## Handoff Summary from b", "Result for b", "## Handoff Summary from a", "Result for a",
  ].join("\n\n"));
});

test("root tasks need no rules, no handoff and no parents", (t) => {
  const first = task("first");
  first.checklist = "";
  assert.equal(assembleContext(project(t), [first], first),
    "# Task first — Title first\n\n## Spec\n\nSpec for first\n\n## Checklist\n\n(empty)");
});

test("an empty summary never falls back to a parent's spec", (t) => {
  const root = project(t);
  const child = task("child", ["parent"]);
  const parent = task("parent");
  parent.handoff = "";
  const prompt = assembleContext(root, [parent, child], child);
  assert.match(prompt, /Summary from parent\n\n\(empty\)$/);
  assert.doesNotMatch(prompt, /Spec for parent/);
  assert.throws(() => assembleContext(root, [child], child), /Unknown task: parent/);
});

test("a project rules path that is a directory fails closed", (t) => {
  const root = project(t);
  mkdirSync(join(root, "CLAUDE.md"));
  assert.throws(() => assembleContext(root, [], task("first")), /regular file/);
});
