import assert from "node:assert/strict";
import { test } from "node:test";
import { parse } from "yaml";
import { parseTask } from "../src/parser.js";
import { vaultViews } from "../src/vaultViews.js";

test("an empty vault includes a usable template and Bases views scoped to task notes", () => {
  const files = vaultViews([], new Map());
  assert.match(files["Dashboard.md"], /No tasks yet/);
  assert.deepEqual(JSON.parse(files["Workflow.canvas"]), { nodes: [], edges: [] });
  assert.equal(parseTask(files["Templates/Task.md"]).id, "new-task");
  const base = parse(files["Tasks.base"]);
  assert.deepEqual(base.filters.and, ['file.folder == "tasks"', 'file.ext == "md"']);
  assert.equal(base.views.length, 2);
});

test("dashboard and canvas refer to original filenames and preserve dependency direction", () => {
  const template = vaultViews([], new Map())["Templates/Task.md"];
  const root = parseTask(template);
  const child = { ...root, id: "child", title: "Build | test", parent_ids: [root.id], handoff: "Done" };
  const files = vaultViews([root, child], new Map([[root.id, "A note.md"], ["child", "b.md"]]));
  const dashboard = files["Dashboard.md"];
  assert.ok(dashboard.includes("[new-task](tasks/A%20note.md)"));
  assert.ok(dashboard.includes("[Read](tasks/b.md#Handoff%20Summary)"));
  assert.ok(dashboard.includes("Build \\| test"));
  const { nodes, edges } = JSON.parse(files["Workflow.canvas"]);
  assert.equal(nodes[0].file, "tasks/A note.md");
  assert.ok(nodes[1].x > nodes[0].x);
  assert.equal(edges[0].fromNode, nodes[0].id);
  assert.equal(edges[0].toNode, nodes[1].id);
  assert.equal(edges[0].toEnd, "arrow");
});
