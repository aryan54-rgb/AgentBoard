import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { claudeRunner } from "../src/runners/claude.js";
import { codexRunner } from "../src/runners/codex.js";
import { mockRunner } from "../src/runners/mock.js";
import { CliRunner } from "../src/runners/process.js";

const prompt = '  --help "quotes" & | $HOME %PATH%\n日本語 🧪\r\n';

test("mock previews the exact input without an existing worktree", async () => {
  assert.equal(await mockRunner.run({ cwd: "", prompt }), prompt);
});

test("CLI adapters use noninteractive commands and fresh sessions", () => {
  assert.equal(claudeRunner.executable, "claude");
  assert.deepEqual(claudeRunner.args, ["-p", "--no-session-persistence"]);
  assert.equal(codexRunner.executable, "codex");
  assert.deepEqual(codexRunner.args, ["exec", "--sandbox", "workspace-write", "--ephemeral", "-"]);
});

test("CLI runs in the selected worktree and delivers arbitrary text only on stdin", async (t) => {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "agentgraph runner ")));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const script = `
    const prompt = require("node:fs").readFileSync(0, "utf8");
    console.error("progress");
    console.log(JSON.stringify({cwd: process.cwd(), args: process.argv.slice(1), prompt}));
  `;
  for (const adapter of [claudeRunner, codexRunner]) {
    const probe = new CliRunner(process.execPath, ["-e", script, "--", ...adapter.args]);
    const output = await probe.run({ cwd, prompt });
    assert.deepEqual(JSON.parse(output), { cwd, args: adapter.args, prompt });
  }
});

test("a prompt-as-argument CLI gets the exact text as its last argument and empty stdin", async () => {
  const script = 'console.log(JSON.stringify({stdin: require("node:fs").readFileSync(0, "utf8"), last: process.argv.at(-1)}))';
  const probe = new CliRunner(process.execPath, ["-e", script, "--", "-p"], true);
  assert.deepEqual(JSON.parse(await probe.run({ cwd: process.cwd(), prompt })), { stdin: "", last: prompt });
});

test("nonzero exits report the code and stderr even if stdin closes early", async () => {
  const failure = new CliRunner(process.execPath, [
    "-e", 'require("node:fs").writeSync(2, "runner unavailable"); process.exit(7)',
  ]);
  await assert.rejects(
    failure.run({ cwd: process.cwd(), prompt: "x".repeat(2_000_000) }),
    /failed \(7\).*runner unavailable/,
  );
});

test("missing executable yields a clear installation diagnostic", async () => {
  const missing = new CliRunner(join(process.cwd(), "no-such-agentgraph-cli"), []);
  await assert.rejects(missing.run({ cwd: process.cwd(), prompt }), /ENOENT.*PATH/);
});
