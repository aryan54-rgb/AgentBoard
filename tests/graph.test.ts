import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { getTask, loadGraph, pendingParents } from "../src/dag.js";
import { parseTask } from "../src/parser.js";

function task(id: string, parents: string[] = []): string {
  return `---
id: ${id}
title: "Build: ${id}"
status: planned
runner: codex
parent_ids: [${parents.join(", ")}]
branch: feat/${id}
worktree: ../wt-${id}
---
## Spec
Implement ${id}.

## Checklist
- [ ] Test changes

## Handoff Summary
`;
}

function project(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "agentgraph-graph-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const tasks = join(root, ".agentgraph", "tasks");
  mkdirSync(tasks, { recursive: true });
  return {
    root,
    write: (name: string, text: string) => writeFileSync(join(tasks, name), text),
  };
}

test("preserves Markdown and counts only checklist list items, including nested checks", () => {
  const source = task("task_01")
    .replace("runner: codex", "runner: antigravity # UI")
    .replace("Implement task_01.", "### Scope\n- [ ] Ignore\n~~~\n## Checklist\n~~~")
    .replace("- [ ] Test changes", `- [x] Parent
  - [X] Child
  - [ ] Remaining
- A plain bullet

> - [x] Quote

~~~
- [x] Example
## Handoff Summary
~~~

1. [x] Final step`)
    .concat("**Ready**\n- [x] Handoff\n\n## Private notes\nNot part of the handoff.");
  const node = parseTask("\uFEFF" + source.replaceAll("\n", "\r\n"));
  assert.equal(node.title, "Build: task_01");
  assert.equal(node.runner, "antigravity");
  assert.equal(node.spec, "### Scope\n- [ ] Ignore\n~~~\n## Checklist\n~~~");
  assert.match(node.checklist, /## Handoff Summary/);
  assert.equal(node.handoff, "**Ready**\n- [x] Handoff");
  assert.deepEqual(node.progress, { completed: 3, total: 4 });
});

test("empty checklist and handoff are valid, including when the file ends at the heading", () => {
  const node = parseTask(task("a").replace("- [ ] Test changes", "").trimEnd());
  assert.deepEqual(node.progress, { completed: 0, total: 0 });
  assert.equal(node.handoff, "");
  assert.equal(node.checklist, "");
});

test("rejects malformed frontmatter, wrong field types, unsafe paths and invalid sections", () => {
  const invalid: [string, string, RegExp][] = [
    ["---", "", /Missing YAML/],
    ["---\n## Spec", "## Spec", /Unterminated YAML/],
    ["id: a", "id: a\nid: b", /Invalid YAML/],
    ["id: a", "id: ../a", /id/],
    ["id: a", "id: 12", /id/],
    ['title: "Build: a"', 'title: " "', /title/],
    ["status: planned", "status: failed", /status/],
    ["runner: codex", "runner: agy", /runner/],
    ["parent_ids: []", "", /parent_ids/],
    ["parent_ids: []", "parent_ids: a", /parent_ids/],
    ["parent_ids: []", "parent_ids: [b, b]", /Duplicate/],
    ["parent_ids: []", "parent_ids: [false]", /parent_ids/],
    ["feat/a", "main", /branch/],
    ["../wt-a", "../../other", /worktree/],
    ["Implement a.", "", /Spec/],
    ["## Checklist", "### Checklist", /Checklist/],
    ["## Spec", "## Spec\n## Spec", /Duplicate/],
    ["## Handoff Summary", "> ## Handoff Summary", /Handoff Summary/],
  ];
  for (const [from, to, pattern] of invalid) {
    assert.throws(() => parseTask(task("a").replace(from, to)), pattern, `${from} => ${to}`);
  }
});

test("loads a stable topological order and checks readiness using direct parent statuses", (t) => {
  const { root, write } = project(t);
  write("notes.txt", "Ignored");
  assert.deepEqual(loadGraph(root), []);
  write("z.md", task("base").replace("planned", "done"));
  write("b.md", task("b", ["base"]).replace("codex", "claude"));
  write("c.md", task("c", ["base"]).replace("planned", "done"));
  write("a.md", task("leaf", ["c", "b"]));
  write("d.md", task("other"));
  const tasks = loadGraph(root);
  assert.deepEqual(tasks.map(({ id }) => id), ["base", "c", "b", "leaf", "other"]);
  assert.deepEqual(pendingParents(tasks, getTask(tasks, "leaf")), ["b"]);
  assert.deepEqual(pendingParents(tasks, getTask(tasks, "b")), []);
  assert.throws(() => getTask(tasks, "nope"), /nope/);
});

test("reports file errors, duplicate IDs, unresolved parents and cycles with their path", (t) => {
  const { root, write } = project(t);
  write("a.md", "bad input");
  assert.throws(() => loadGraph(root), /a\.md.*frontmatter/);
  write("a.md", task("a", ["b"]));
  assert.throws(() => loadGraph(root), /a references missing parent b/);
  write("b.md", task("a"));
  assert.throws(() => loadGraph(root), /b\.md.*Duplicate task ID a/);
  write("b.md", task("b", ["b"]));
  assert.throws(() => loadGraph(root), /cycle.*b -> b/);
  write("b.md", task("b", ["c"]));
  write("c.md", task("c", ["a"]));
  assert.throws(() => loadGraph(root), /cycle.*a -> b -> c -> a/);
});
