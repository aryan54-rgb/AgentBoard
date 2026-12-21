import type { Task } from "./schema.js";

const template = `---
id: new-task
title: Replace this title
status: planned
runner: codex
priority: medium
memory: []
parent_ids: []
branch: feat/new-task
worktree: ../wt-new-task
---

## Spec

Describe the change, files in scope, and acceptance criteria.

## Checklist

- [ ] Implement the change
- [ ] Verify the acceptance criteria

## Handoff Summary
`;

const base = `filters:
  and:
    - 'file.folder == "tasks"'
    - 'file.ext == "md"'
views:
  - type: table
    name: Open
    filters:
      and:
        - 'status != "done"'
    order: [file.name, title, status, priority, runner, track, parent_ids]
  - type: table
    name: All tasks
    order: [file.name, title, status, priority, runner, track, parent_ids, branch]
`;

// The graph loader returns tasks in dependency order, so each parent already has a column.
export function vaultViews(tasks: Task[], filenames: Map<string, string>): Record<string, string> {
  const columns = new Map<string, number>();
  const heights: number[] = [];
  const rows: string[] = [];
  const nodes = tasks.map(task => {
    const filename = filenames.get(task.id);
    if (!filename) throw new Error(`Missing filename for task ${task.id}`);
    const column = task.parent_ids.reduce((max, id) => Math.max(max, columns.get(id)! + 1), 0);
    columns.set(task.id, column);
    const row = heights[column] ?? 0;
    heights[column] = row + 1;

    const path = "tasks/" + encodeURIComponent(filename).replaceAll("(", "%28").replaceAll(")", "%29");
    const title = task.title.replace(/[\\|`*_\[\]<>~]/g, "\\$&");
    const { completed, total } = task.progress;
    const handoff = `[${task.handoff ? "Read" : "Write"}](${path}#Handoff%20Summary)`;
    rows.push(`| [${task.id}](${path}) | ${title} | ${task.status} | ${task.runner} | ${completed}/${total} | ${handoff} |`);

    return { id: task.id, type: "file", file: "tasks/" + filename,
      x: column * 520, y: row * 400, width: 400, height: 340 };
  });
  const edges = tasks.flatMap(task => task.parent_ids.map(parent => ({
    id: `${parent}:${task.id}`, fromNode: parent, fromSide: "right",
    toNode: task.id, toSide: "left", toEnd: "arrow",
  })));
  const table = rows.length ? [
    "| Task | Title | Status | Runner | Checks | Handoff |",
    "| --- | --- | --- | --- | --- | --- |",
    ...rows,
  ].join("\n") : "No tasks yet.";

  return {
    "Dashboard.md": `# AgentGraph

[[Workflow.canvas|Workflow]] · [[Tasks.base|Task properties]] · [[Templates/Task|Task template]]

## Tasks in dependency order

${table}

To add a task, copy [[Templates/Task]] into the tasks folder and replace every occurrence of new-task with the new ID. Update the title, spec, and checklist. Set parent_ids to the prerequisite IDs.

## Project notes

- [[Memory/Architecture]] · [[Memory/Decisions]] · [[Memory/Lessons]]
- [[Agents/Claude]] · [[Agents/Codex]] · [[Agents/Antigravity]]
`,
    "Workflow.canvas": JSON.stringify({ nodes, edges }, null, 2) + "\n",
    "Tasks.base": base,
    "Templates/Task.md": template,
    "Agents/Claude.md": "# Claude\n\nPlans tasks and runs work assigned to claude. Record project-specific guidance here.\n",
    "Agents/Codex.md": "# Codex\n\nRuns work assigned to codex. Record build commands and verification steps here.\n",
    "Agents/Antigravity.md": "# Antigravity\n\nPreview only. Record visual references and design constraints here.\n",
    "Memory/Architecture.md": "# Architecture\n\nDescribe components, boundaries, and data flow.\n",
    "Memory/Decisions.md": "# Decisions\n\nRecord each decision, its date, rationale, and affected tasks.\n",
    "Memory/Lessons.md": "# Lessons\n\nRecord failure symptoms, fixes, and checks that prevent recurrence.\n",
  };
}
