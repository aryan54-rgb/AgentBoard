import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { loadGraph } from "../src/dag.js";
import { syncVault, installPlugin } from "../src/obsidian.js";
import { parseTask } from "../src/parser.js";
import { planTasks } from "../src/planner.js";

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "agentgraph vault "));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  const file = (name: string) => join(root, ".agentgraph", name);
  const read = (name: string) => readFileSync(file(name), "utf8");
  return { root, file, read };
}

test("sync initializes an empty vault, refreshes snapshots and preserves user files", t => {
  const { root, file, read } = fixture(t);
  const cli = join(import.meta.dirname, "../src/cli.js");
  const run = (...args: string[]) => execFileSync(process.execPath, [cli, ...args], { cwd: root, encoding: "utf8" });
  assert.match(run("obsidian", "sync"), /Dashboard.md/);
  assert.equal(syncVault(root), 0);
  const template = read("Templates/Task.md");
  writeFileSync(file("Memory/Decisions.md"), "Keep these notes");
  writeFileSync(file("tasks/new-task.md"), template.replace("memory: []", "memory: [Decisions]"));
  assert.equal(syncVault(root), 2);
  assert.match(read("Dashboard.md"), /tasks\/new-task.md/);
  assert.match(run("context", "new-task"), /Keep these notes/);
  writeFileSync(file("Workflow.canvas"), "my layout");
  writeFileSync(file("tasks/new-task.md"), template.replace("planned", "review"));
  assert.throws(() => syncVault(root), /Preserving edited Workflow/);
  assert.equal(read("Workflow.canvas"), "my layout");
  assert.match(read("Dashboard.md"), /planned/);
  assert.equal(read("tasks/new-task.md"), template.replace("planned", "review"));
});

test("planner links resolve to task IDs and mixed duplicates are invalid", async t => {
  const { root, read } = fixture(t);
  syncVault(root);
  const tasks = ["a", "b"].map(id => ({ id, title: id, runner: "codex", parent_ids: id === "a" ? [] : ["a"],
    spec: "test", checklist: ["check"] }));
  await planTasks(root, "test", { run: { run: async () => JSON.stringify({ tasks }) } });
  const child = read("tasks/b.md");
  assert.ok(child.includes("[[tasks/a]]"));
  assert.deepEqual(loadGraph(root)[1].parent_ids, ["a"]);
  assert.throws(() => parseTask(child.replace("[[tasks/a]]", "[[../a]]")), /parent_ids/);
  assert.throws(() => parseTask(read("Templates/Task.md").replace("parent_ids: []",
    'parent_ids: [a, "[[a]]"]')), /Duplicate/);
  syncVault(root);
  assert.equal(JSON.parse(read("Workflow.canvas")).edges.length, 1);
});

test("plugin installation is repeatable and leaves custom code alone", t => {
  const { root, read, file } = fixture(t);
  const folder = ".obsidian/plugins/agentgraph/";
  installPlugin(root);
  installPlugin(root);
  assert.equal(JSON.parse(read(folder + "manifest.json")).id, "agentgraph");
  writeFileSync(file(folder + "main.js"), "// local");
  assert.throws(() => installPlugin(root), /Existing plugin differs/);
  assert.equal(read(folder + "main.js"), "// local");
});
