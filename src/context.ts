import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getTask } from "./dag.js";
import { isMemoryName, type Task } from "./schema.js";

export function assembleContext(root: string, tasks: Task[], task: Task): string {
  const sections: string[] = [];
  for (const name of ["AGENTS.md", "CLAUDE.md"]) {
    const path = join(root, name);
    const file = lstatSync(path, { throwIfNoEntry: false });
    if (!file) continue;
    if (!file.isFile()) throw new Error(`Expected a regular file for project rules: ${name}`);
    const rules = readFileSync(path, "utf8").trim();
    if (rules) sections.push(`# Project rules (${name})\n\n${rules}`);
  }

  if (task.memory?.length) {
    const vault = join(root, ".agentgraph");
    const directory = join(vault, "Memory");
    for (const path of [vault, directory]) {
      if (!lstatSync(path, { throwIfNoEntry: false })?.isDirectory()) {
        throw new Error(`Expected a regular directory for task memory: ${path}`);
      }
    }
    for (const name of task.memory) {
      if (!isMemoryName(name)) throw new Error("Invalid memory note name");
      const path = join(directory, `${name}.md`);
      const file = lstatSync(path, { throwIfNoEntry: false });
      if (!file) throw new Error(`Missing memory note for ${task.id}: ${path}`);
      if (!file.isFile()) throw new Error(`Expected a regular file for task memory: ${path}`);
      const content = readFileSync(path, "utf8").trim();
      if (content) sections.push(`# Project memory (${name}.md)\n\n${content}`);
    }
  }

  sections.push(
    `# Task ${task.id} — ${task.title}`,
    `## Spec\n\n${task.spec}`,
    `## Checklist\n\n${task.checklist || "(empty)"}`,
  );
  for (const id of task.parent_ids) {
    const parent = getTask(tasks, id);
    sections.push(`## Handoff Summary from ${id}\n\n${parent.handoff || "(empty)"}`);
  }
  return sections.join("\n\n");
}
