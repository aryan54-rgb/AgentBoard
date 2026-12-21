import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { assembleContext } from "../src/context.js";
import { parseTask } from "../src/parser.js";

function project(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "agentgraph-memory-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, ".agentgraph"));
  return root;
}

function task(fields: string) {
  return parseTask(`---
id: sample
title: Example
runner: codex
status: planned
parent_ids: []
branch: feat/sample
worktree: ../wt-sample
${fields}
---
## Spec
Read the notes.
## Checklist
## Handoff Summary`);
}

test("memory is opt-in, ordered, and scoped to selected notes", t => {
  const root = project(t);
  const dir = join(root, ".agentgraph", "Memory");
  mkdirSync(dir);
  writeFileSync(join(root, "CLAUDE.md"), "Rules");
  writeFileSync(join(dir, "Decisions.md"), "Choose CSV");
  writeFileSync(join(dir, "Architecture.md"), "Use [[Secret]]");
  writeFileSync(join(dir, "Secret.md"), "Excluded");
  const selected = task("priority: high\nmemory: [Decisions, Architecture]");
  assert.equal(selected.priority, "high");
  const prompt = assembleContext(root, [], selected);
  assert.match(prompt, /Rules.*Choose CSV.*Use \[\[Secret\]\].*# Task sample/s);
  assert.doesNotMatch(prompt, /Excluded/);
  assert.doesNotMatch(assembleContext(root, [], task("memory: []")), /Choose CSV/);
});

test("rejects invalid priority, unsafe memory names and duplicate references", () => {
  assert.throws(() => task("priority: urgent"), /priority/);
  for (const value of ["null", "Decisions", "[123]", "[A, a]", "[../A]", "[A.md]", "['A\\B']", "[CON]", "['']"]) {
    assert.throws(() => task(`memory: ${value}`), /memory/);
  }
});

test("missing or nonregular memory notes fail at prompt assembly", t => {
  const root = project(t);
  const prompt = () => assembleContext(root, [], task("memory: [Notes]"));
  assert.throws(prompt, /regular directory/);
  const dir = join(root, ".agentgraph", "Memory");
  mkdirSync(dir);
  assert.throws(prompt, /Missing memory note.*Notes.md/);
  mkdirSync(join(dir, "Notes.md"));
  assert.throws(prompt, /regular file/);
});

test("memory directory cannot redirect outside the vault", t => {
  const root = project(t);
  symlinkSync(root, join(root, ".agentgraph", "Memory"), "junction");
  assert.throws(() => assembleContext(root, [], task("memory: [Notes]")), /regular directory/);
});
