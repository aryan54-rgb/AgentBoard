import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseTask } from "./parser.js";
import type { Task } from "./schema.js";

export function topologicalOrder(nodes: Map<string, Task>): Task[] {
  const ordered: Task[] = [];
  const visited = new Set<string>();
  // Keep the active DFS path explicitly so long chains never exhaust the JS call stack.
  const active = new Set<string>();
  for (const task of nodes.values()) {
    if (visited.has(task.id)) continue;
    const stack = [{ task, next: 0 }];
    active.add(task.id);
    while (stack.length) {
      const frame = stack[stack.length - 1]!;
      const parentId = frame.task.parent_ids[frame.next++];
      if (parentId === undefined) {
        stack.pop();
        active.delete(frame.task.id);
        visited.add(frame.task.id);
        ordered.push(frame.task);
        continue;
      }
      if (visited.has(parentId)) continue;
      const parent = nodes.get(parentId);
      if (!parent) throw new Error(`Task ${frame.task.id} references missing parent ${parentId}`);
      if (active.has(parentId)) {
        const path = stack.map(({ task }) => task.id);
        const cycle = [...path.slice(path.indexOf(parentId)), parentId];
        throw new Error(`Dependency cycle: ${cycle.join(" -> ")}`);
      }
      active.add(parentId);
      stack.push({ task: parent, next: 0 });
    }
  }
  return ordered;
}

export function loadGraph(root: string, filenames?: Map<string, string>): Task[] {
  const state = join(root, ".agentgraph");
  const directory = join(state, "tasks");
  for (const path of [state, directory]) {
    const entry = lstatSync(path, { throwIfNoEntry: false });
    if (!entry) throw new Error(`Missing ${path}. Run agentgraph init first.`);
    if (!entry.isDirectory()) throw new Error(`Expected a regular directory at ${path}`);
  }
  const nodes = new Map<string, Task>();
  const files = readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.md$/i.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  for (const file of files) {
    try {
      const task = parseTask(readFileSync(join(directory, file), "utf8"));
      if (nodes.has(task.id)) throw new Error(`Duplicate task ID ${task.id}`);
      nodes.set(task.id, task);
      filenames?.set(task.id, file);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`${file}: ${message}`, { cause: error });
    }
  }
  return topologicalOrder(nodes);
}

export function getTask(tasks: Task[], id: string): Task {
  const task = tasks.find((candidate) => candidate.id === id);
  if (!task) throw new Error(`Unknown task: ${id}`);
  return task;
}

export function pendingParents(tasks: Task[], task: Task): string[] {
  return task.parent_ids.filter((id) => getTask(tasks, id).status !== "done");
}
