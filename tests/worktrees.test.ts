import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { createWorktree, listWorktrees, removeWorktree } from "../src/worktrees.js";

const task = { id: "task-01", branch: "feat/task-01", worktree: "../wt-task-01" };
const other = { id: "other", branch: "feat/other", worktree: "../wt-other" };

function git(cwd: string, ...args: string[]) {
  return execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true, stdio: "pipe" }).trim();
}

function setup(t: TestContext, commit = true) {
  const parent = realpathSync.native(tmpdir());
  const base = mkdtempSync(join(parent, "AgentGraph worktree "));
  t.after(() => {
    assert.equal(dirname(realpathSync.native(base)), parent);
    assert.match(basename(base), /^AgentGraph worktree /);
    rmSync(base, { recursive: true, force: true, maxRetries: 3 });
  });
  const root = join(base, "project å");
  const path = join(base, "wt-task-01");
  mkdirSync(root);
  git(root, "init", "-b", "main");
  git(root, "config", "user.name", "AgentGraph test");
  git(root, "config", "user.email", "test@example.invalid");
  git(root, "config", "commit.gpgSign", "false");
  git(root, "config", "core.hooksPath", join(base, "no hooks"));
  if (commit) {
    writeFileSync(join(root, "source"), "initial");
    writeFileSync(join(root, ".gitignore"), "ignored.txt\n");
    git(root, "add", ".");
    git(root, "commit", "-m", "initial");
  }
  return { root, path };
}

test("isolates task files, lists only matching worktrees and preserves branch commits", t => {
  const { root, path } = setup(t);
  assert.equal(createWorktree(root, task), path);
  assert.equal(createWorktree(root, task), path);
  assert.equal(git(path, "branch", "--show-current"), task.branch);
  writeFileSync(join(path, "source"), "worker");
  assert.equal(readFileSync(join(root, "source"), "utf8"), "initial");
  git(path, "commit", "-am", "worker change");
  const second = createWorktree(root, other);
  assert.equal(readFileSync(join(second, "source"), "utf8"), "initial");
  assert.deepEqual(listWorktrees(root, [task]), [{ id: task.id, branch: task.branch, path }]);
  removeWorktree(root, task);
  assert.equal(existsSync(path), false);
  assert.equal(existsSync(second), true);
  assert.deepEqual(listWorktrees(root, [task]), []);
  assert.equal(git(root, "show", task.branch + ":source"), "worker");
  assert.equal(createWorktree(root, task), path);
  assert.equal(readFileSync(join(path, "source"), "utf8"), "worker");
});

test("requires an initial commit and the project root", t => {
  const { root, path } = setup(t, false);
  assert.deepEqual(listWorktrees(root, [task]), []);
  assert.throws(() => createWorktree(root, task), /initial Git commit/);
  const nested = join(root, "nested");
  mkdirSync(nested);
  assert.throws(() => createWorktree(nested, task), /repository root/);
  assert.equal(existsSync(path), false);
});

test("refuses reuse or removal when dirty or locked, and protects ignored files", t => {
  const { root, path } = setup(t);
  createWorktree(root, task);
  git(root, "worktree", "lock", "--reason", "busy", path);
  assert.throws(() => removeWorktree(root, task), /locked/);
  assert.throws(() => createWorktree(root, task), /locked/);
  git(root, "worktree", "unlock", path);
  for (const file of ["ignored.txt", "new.txt", "source"]) {
    const name = join(path, file);
    writeFileSync(name, "keep this");
    if (file !== "ignored.txt") assert.throws(() => createWorktree(root, task), /not clean/);
    assert.throws(() => removeWorktree(root, task), /not clean/);
    assert.equal(readFileSync(name, "utf8"), "keep this");
    rmSync(name);
  }
});

test("rejects unsafe metadata and never adopts a different branch or arbitrary path", t => {
  const { root, path } = setup(t);
  for (const bad of [{ ...task, branch: "main" }, { ...task, worktree: ".." },
    { id: "a/b", branch: "feat/a/b", worktree: "../wt-a/b" }]) {
    assert.throws(() => createWorktree(root, bad), /Invalid task/);
    assert.throws(() => removeWorktree(root, bad), /Invalid task/);
  }
  mkdirSync(path);
  assert.throws(() => createWorktree(root, task), /already exists/);
  assert.throws(() => removeWorktree(root, task), /No matching/);
  git(root, "worktree", "add", "-b", "manual", path);
  assert.deepEqual(listWorktrees(root, [task]), []);
  assert.throws(() => createWorktree(root, task), /No matching/);
  assert.throws(() => removeWorktree(root, task), /No matching/);
  assert.equal(git(path, "branch", "--show-current"), "manual");
});

test("rejects a pre-existing directory symlink or junction at the target", t => {
  const { root, path } = setup(t);
  symlinkSync(root, path, process.platform === "win32" ? "junction" : "dir");
  assert.throws(() => createWorktree(root, task), /already exists/);
  assert.throws(() => removeWorktree(root, task), /No matching/);
  assert.equal(git(root, "branch", "--show-current"), "main");
});

test("rejects a checkout whose .git pointer was redirected to another repository", t => {
  const { root, path } = setup(t);
  const foreign = setup(t);
  createWorktree(root, task);
  createWorktree(foreign.root, task);
  rmSync(join(path, ".git"));
  writeFileSync(join(path, ".git"), readFileSync(join(foreign.path, ".git")));
  assert.throws(() => createWorktree(root, task), /Unexpected repository/);
  assert.throws(() => removeWorktree(root, task), /Unexpected repository/);
  assert.equal(existsSync(path), true);
  assert.equal(existsSync(foreign.path), true);
});
