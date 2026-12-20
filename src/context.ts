import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getTask } from "./dag.js";
import type { Task } from "./schema.js";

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
