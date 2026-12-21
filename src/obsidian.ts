import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadGraph } from "./dag.js";
import { vaultViews } from "./vaultViews.js";

function directory(parent: string, name: string): string {
  const dir = join(parent, name);
  if (!lstatSync(dir, { throwIfNoEntry: false })) mkdirSync(dir);
  if (!lstatSync(dir).isDirectory()) throw new Error(`Expected a regular directory at ${dir}`);
  return dir;
}

function read(path: string): string | undefined {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return;
  if (!stat.isFile()) throw new Error(`Expected a regular file at ${path}`);
  return readFileSync(path, "utf8");
}

function write(path: string, content: string, previous?: string) {
  if (previous === undefined) return writeFileSync(path, content, { flag: "wx" });
  const tmp = path + ".agentgraph-tmp-" + process.pid;
  writeFileSync(tmp, content, { flag: "wx" });
  try {
    if (read(path) !== previous) throw new Error(`File changed during sync: ${path}`);
    renameSync(tmp, path);
  } finally {
    rmSync(tmp, { force: true });
  }
}

const digest = (text: string) => createHash("sha256").update(text).digest("hex");

// Only refresh unedited generated views. Everything else is a one-time starter note.
export function syncVault(root: string): number {
  const vault = directory(root, ".agentgraph");
  directory(vault, "tasks");
  const filenames = new Map<string, string>();
  const tasks = loadGraph(root, filenames);
  const views = vaultViews(tasks, filenames);
  const state = join(vault, ".views.json");
  const before = read(state);
  const hashes = JSON.parse(before ?? "{}");
  const next: Record<string, string> = {};
  const changes: Array<{ path: string; content: string; previous?: string }> = [];
  for (const [name, content] of Object.entries(views)) {
    const parts = name.split("/");
    const file = parts.pop()!;
    const path = join(parts.reduce(directory, vault), file);
    const previous = read(path);
    if (["Dashboard.md", "Workflow.canvas", "Tasks.base"].includes(name)) {
      next[name] = digest(content);
      if (previous !== undefined && previous !== content && hashes[name] !== digest(previous)) {
        throw new Error(`Preserving edited ${name}. Rename it to keep your copy, then run obsidian sync again.`);
      }
    } else if (previous !== undefined) continue;
    if (previous !== content) changes.push({ path, content, previous });
  }
  for (const change of changes) write(change.path, change.content, change.previous);
  const after = JSON.stringify(next, null, 2) + "\n";
  if (before !== after) write(state, after, before);
  return changes.length;
}

export function installPlugin(root: string) {
  const folder = [".agentgraph", ".obsidian", "plugins", "agentgraph"].reduce(directory, root);
  const source = join(import.meta.dirname, "..", "..", "obsidian-plugin");
  const files = ["manifest.json", "main.js"].map(name => {
    const path = join(folder, name);
    const content = readFileSync(join(source, name), "utf8");
    const previous = read(path);
    if (previous !== undefined && previous !== content) {
      throw new Error(`Existing plugin differs at ${path}. Move the old plugin directory aside before installing.`);
    }
    return { path, content, previous };
  });
  for (const { path, content, previous } of files) if (previous === undefined) write(path, content);
}
