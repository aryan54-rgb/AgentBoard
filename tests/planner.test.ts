import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { loadGraph } from "../src/dag.js";
import { planTasks } from "../src/planner.js";
import type { Runner } from "../src/runners/types.js";

function setup(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "agentgraph planner "));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  mkdirSync(join(root, ".agentgraph", "tasks"), { recursive: true });
  const files = () => readdirSync(join(root, ".agentgraph", "tasks")).sort();
  return { root, files };
}
const node = (id: string, parents: string[] = [], extra: object = {}) =>
  ({ id, title: `Task: ${id}`, track: "backend", runner: "codex", parent_ids: parents, spec: `Do ${id}`, checklist: ["a", "b"], ...extra });
const reply = (...tasks: object[]): Runner => ({ run: async () => "Here:\n```json\n" + JSON.stringify({ tasks }) + "\n```" });

test("a good plan writes valid files", async (t) => {
  const { root, files } = setup(t);
  const ids = await planTasks(root, "idea", { run: reply(node("a"), node("b", ["a"])), extraSpec: "See img.png" });
  assert.deepEqual(ids, ["a", "b"]);
  assert.deepEqual(files(), ["a.md", "b.md"]);
  const graph = loadGraph(root);
  assert.equal(graph.length, 2);
  assert.match(graph[0]!.spec, /See img\.png/);
  assert.equal(graph[1]!.title, "Task: b");
});

test("bad plans write nothing", async (t) => {
  const { root, files } = setup(t);
  await planTasks(root, "x", { run: reply(node("old")) });
  const cases: [string, Runner, RegExp][] = [
    ["bad json", { run: async () => "```json\n{nope\n```" }, /not valid JSON/],
    ["duplicate", reply(node("fresh"), node("old")), /Duplicate task ID old/],
    ["cycle", reply(node("x1", ["x2"]), node("x2", ["x1"])), /cycle/],
    ["missing parent", reply(node("y1", ["ghost"])), /missing parent/],
    ["schema", reply(node("z1", [], { runner: "gpt" })), /runner/],
  ];
  for (const [name, run, pattern] of cases) {
    await assert.rejects(planTasks(root, "x", { run }), pattern, name);
    assert.deepEqual(files(), ["old.md"], name);
  }
});

test("runner override applies and new nodes may depend on existing ones", async (t) => {
  const { root } = setup(t);
  await planTasks(root, "x", { run: reply(node("old")) });
  await planTasks(root, "y", { runner: "antigravity", run: reply(node("new", ["old"])) });
  const graph = loadGraph(root);
  assert.deepEqual(graph.map((x) => x.runner), ["codex", "antigravity"]);
  assert.deepEqual(graph[1]!.parent_ids, ["old"]);
});
