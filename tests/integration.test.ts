import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { assembleContext } from "../src/context.js";
import { getTask, loadGraph } from "../src/dag.js";
import { dispatch } from "../src/dispatcher.js";
import { removeWorktree } from "../src/worktrees.js";

const cli = join(import.meta.dirname, "..", "src", "cli.js");

function fixture(t: TestContext) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), "agentgraph integration ")));
  t.after(() => rmSync(base, { recursive: true, force: true, maxRetries: 3 }));
  const root = join(base, "project");
  const checkout = join(base, "wt-child");
  mkdirSync(root);
  function run(...args: string[]) {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: "utf8" });
    if (result.error) throw result.error;
    return result;
  }
  function write(id: string, status: string, runner: string, parents: string[] = []) {
    writeFileSync(join(root, ".agentgraph", "tasks", id + ".md"), `---
id: ${id}
title: Task ${id}
runner: ${runner}
parent_ids: [${parents.join(", ")}]
status: ${status}
branch: feat/${id}
worktree: ../wt-${id}
---
## Spec
Work on ${id}
## Checklist
- [ ] Check ${id}
## Handoff Summary
Handoff for ${id}
`);
  }
  assert.equal(run("init").status, 0);
  write("parent", "done", "claude");
  write("child", "queued", "codex", ["parent"]);
  return { root, checkout, run, write };
}

test("local commands, including default dispatch, work before the first commit", (t) => {
  const { run, checkout } = fixture(t);
  assert.equal(run("init").status, 0);
  assert.match(run("validate").stdout, /Valid DAG \(2 tasks\)/);
  assert.match(run("list").stdout, /child\tqueued\tcodex\t0\/1\tyes/);
  const context = run("context", "child").stdout;
  assert.match(context, /Work on child/);
  assert.match(context, /Handoff for parent/);
  assert.doesNotMatch(context, /Work on parent/);
  assert.equal(run("run", "child").stdout, context);
  assert.equal(run("run", "child", "--dry-run").stdout, context);
  assert.equal(run("run", "child", "--dry-run", "--execute").status, 1);
  assert.equal(run("run", "child", "--execut").status, 1);
  assert.equal(existsSync(checkout), false);
});

test("live dispatch rejects unfinished dependencies, completed tasks and unsupported adapters before Git", async (t) => {
  const { root, checkout, write } = fixture(t);
  write("parent", "review", "claude");
  let tasks = loadGraph(root);
  await assert.rejects(dispatch(root, tasks, getTask(tasks, "child"), true, {}), /Waiting for parents: parent/);
  write("parent", "done", "claude");
  write("child", "planned", "antigravity", ["parent"]);
  tasks = loadGraph(root);
  await assert.rejects(dispatch(root, tasks, getTask(tasks, "parent"), true, {}), /is done/);
  await assert.rejects(dispatch(root, tasks, getTask(tasks, "child"), true), /No live runner for antigravity/);
  assert.equal(existsSync(checkout), false);
});

test("dispatch uses an isolated checkout, returns runner output and preserves failures for review", async (t) => {
  const { root, checkout, run } = fixture(t);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "pipe" });
  git("init", "-b", "main");
  git("config", "core.hooksPath", join(root, "no-hooks"));
  git("add", ".agentgraph");
  git("-c", "user.name=AgentGraph", "-c", "user.email=test@example.invalid",
    "commit", "--no-gpg-sign", "-m", "fixture");
  const tasks = loadGraph(root);
  const task = getTask(tasks, "child");
  const output = await dispatch(root, tasks, task, true, {
    codex: { async run({ cwd, prompt }) {
      assert.equal(cwd, checkout);
      assert.equal(prompt, assembleContext(root, tasks, task));
      assert.ok(existsSync(join(cwd, ".git")));
      assert.throws(() => removeWorktree(root, task), /locked/);
      await assert.rejects(dispatch(root, tasks, task, true, {
        codex: { async run() { throw new Error("duplicate dispatch"); } },
      }), /locked/);
      return "Ready for review";
    } },
  });
  assert.equal(output, "Ready for review");
  assert.match(run("worktree", "list").stdout, /child\tfeat\/child/);
  assert.equal(run("worktree", "remove", "child").status, 0);
  assert.equal(existsSync(checkout), false);
  assert.equal(run("worktree", "create", "child").status, 0);
  await assert.rejects(dispatch(root, tasks, task, true, {
    codex: { async run({ cwd }) {
      writeFileSync(join(cwd, "partial.txt"), "work in progress");
      throw new Error("simulated failure");
    } },
  }), /simulated failure/);
  assert.throws(() => removeWorktree(root, task), /not clean/);
  assert.equal(readFileSync(join(checkout, "partial.txt"), "utf8"), "work in progress");
  assert.equal(existsSync(join(root, "partial.txt")), false);
});
