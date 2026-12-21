import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { runInNewContext } from "node:vm";

test("desktop plugin routes commands and gates live execution on confirmation", () => {
  const commands = new Map<string, () => void>();
  const buttons = new Map<string, { onclick?: () => void }>();
  const calls: string[][] = [];
  const cwd = path.resolve("example project");
  let active = "tasks/example.md";
  let url = "";
  const modules = new Map<string, unknown>([
    ["node:path", path],
    ["electron", { shell: { openExternal(value: string) { url = value; } } }],
    ["node:child_process", {
      execFile(bin: string, args: string[], opts: { cwd: string; shell: boolean }, done: Function) {
        assert.equal(bin, "node");
        assert.equal(opts.cwd, cwd);
        assert.equal(opts.shell, false);
        assert.equal(args[0], path.join(cwd, "dist", "src", "cli.js"));
        calls.push([...args].slice(1));
        done(null, "OK", "");
      },
    }],
    ["obsidian", {
      Plugin: class {
        app = {
          vault: { adapter: { getBasePath: () => path.join(cwd, ".agentgraph") } },
          workspace: { getActiveFile: () => ({ path: active }) },
          metadataCache: { getFileCache: () => ({ frontmatter: { id: "task-a", runner: "codex" } }) },
        };
        addCommand({ id, callback }: { id: string; callback: () => void }) { commands.set(id, callback); }
      },
      Notice: class {},
      Modal: class {
        titleEl = { setText() {} };
        contentEl = { createEl(tag: string, { text }: { text: string }) {
          const el = {};
          if (tag === "button") buttons.set(text, el);
          return el;
        } };
        open() {}
        close() {}
      },
    }],
  ]);
  const plugin = { exports: class { onload() {} } };
  runInNewContext(readFileSync("obsidian-plugin/main.js", "utf8"), {
    module: plugin, require: (id: string) => modules.get(id),
  });
  new plugin.exports().onload();
  assert.equal(calls.length, 0);
  for (const id of ["validate", "sync", "board", "preview", "execute"]) commands.get(id)!();
  assert.equal(url, "http://127.0.0.1:4173/");
  buttons.get("Cancel")!.onclick!();
  assert.deepEqual(calls, [["validate"], ["obsidian", "sync"], ["context", "task-a"]]);
  commands.get("execute")!();
  buttons.get("Run live")!.onclick!();
  assert.deepEqual(calls[3], ["run", "task-a", "--execute"]);
  commands.get("execute")!();
  active = "Templates/example.md";
  buttons.get("Run live")!.onclick!();
  commands.get("preview")!();
  assert.equal(calls.length, 4);
});
