import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { appWindowCommand } from "../src/desktop.js";

test("app window uses Edge --app on Windows only", () => {
  const base = mkdtempSync(join(tmpdir(), "ag-edge-"));
  const dir = join(base, "Microsoft", "Edge", "Application");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "msedge.exe"), "");
  const cmd = appWindowCommand("http://127.0.0.1:1", { "ProgramFiles(x86)": base }, "win32");
  assert.deepEqual(cmd, { exe: join(dir, "msedge.exe"), args: ["--app=http://127.0.0.1:1"] });
  assert.equal(appWindowCommand("http://127.0.0.1:1", { "ProgramFiles(x86)": base }, "linux"), undefined);
  assert.equal(appWindowCommand("http://127.0.0.1:1", {}, "win32"), undefined);
});

test("--app is rejected outside serve", () => {
  const cli = join(import.meta.dirname, "..", "src", "cli.js");
  const r = spawnSync(process.execPath, [cli, "list", "--app"], { encoding: "utf8" });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /--app only works with serve/);
});
