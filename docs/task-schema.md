# Markdown Task Node

Put one UTF-8 Markdown file per task directly in `.agentgraph/tasks/`. Use the ID as the filename for easy lookup. The YAML `id` determines identity. The graph is rebuilt on every command from regular Markdown files in that directory.

## Standalone template

Save as `.agentgraph/tasks/task-01.md`.

```markdown
---
id: task-01
title: Define the CSV format
status: planned
runner: claude
parent_ids: []
branch: feat/task-01
worktree: ../wt-task-01
---

## Spec

Define the encoding and column order for a book catalog. Record the result in the handoff.

## Checklist

- [ ] Choose an encoding
- [ ] Specify the header row

## Handoff Summary
```

## Required fields

| Field | Contract |
| --- | --- |
| `id` | Unique string matching `^[a-z0-9]+(?:[-_][a-z0-9]+)*$`. Quote numeric or boolean-looking IDs in YAML. |
| `title` | Nonempty, single-line string. Quote titles with YAML punctuation. |
| `status` | One of `planned`, `queued`, `in_progress`, `review`, `done`. |
| `runner` | One of `claude`, `codex`, `antigravity`. Dry runs work for every choice. |
| `parent_ids` | Ordered array of distinct direct parent IDs. Use `[]` for roots or e.g. `[task-01, task-02]` for two prerequisites. |
| `branch` | Exactly `feat/<id>`. |
| `worktree` | Exactly `../wt-<id>`, relative to the project root, using forward slashes on every platform. |

Start and end the frontmatter with a line containing `---`. Use plain YAML values without aliases. The optional `track` field is a nonempty, single-line string used to filter the web board. Unknown fields are ignored. Invalid fields, duplicate IDs, missing parents and cycles fail the whole graph. Cycle errors include the path. Deterministic traversal visits sorted filenames and recursively places parents before children in their declared order.

## Obsidian dependency links

Use `parent_ids: ["[[tasks/task-01]]", task-02]` to mix a quoted Obsidian link with a plain ID. The parser also accepts `"[[task-01]]"` and an optional `.md` suffix. Both forms resolve to the YAML ID before duplicate and cycle checks. Use matching filenames for links. Keep plain IDs for parents whose filenames differ from their IDs. Headings, aliases, and paths outside `tasks/` are unsupported in this property.

## Optional priority and memory

Add these properties inside the YAML frontmatter to label a task and select project notes.

```yaml
priority: high
memory: [Decisions, Architecture]
```

`priority` accepts `low`, `medium`, or `high` for sorting in Obsidian. It does not affect readiness or execution order.

`memory` selects notes in list order. The example includes `.agentgraph/Memory/Decisions.md` and `.agentgraph/Memory/Architecture.md`. Omit the property or use `[]` to include none. Use distinct names ignoring case, starting with a letter or digit and containing only ASCII letters, digits, underscores, or hyphens. Omit paths and extensions. Reserved Windows device names are invalid.

Graph validation checks the property format. Prompt assembly checks the files and fails on missing notes, symbolic links, or nonregular files. Review selected notes before execution because the provider receives their full text. Links inside notes are never expanded.

## Sections and progress

Include each of the three case-sensitive, top-level H2 headings exactly once. A top-level H1 or H2 ends the previous section. Use H3 headings within a section.

- **Spec** must contain the task instructions. Include constraints, file scope and acceptance criteria here.
- **Checklist** can be empty. A Markdown list item starting with `[ ]`, `[x]` or `[X]` contributes one to the total. Checked items contribute one to completed. Nested items count. Block quotes, code examples and boxes in other sections are excluded. An empty list yields `0/0`.
- **Handoff Summary** can start empty. Before marking a task done, record what changed, how it was verified and anything downstream tasks need. Progress is independent of status. Checking every box leaves status unchanged.

## Context boundary

The prompt contains any nonempty root `AGENTS.md` and `CLAUDE.md`, in that order, followed by the selected task's nonempty memory notes. Next come the task's ID, title, Spec and Checklist, followed by the Handoff Summary of each direct parent in `parent_ids` order. Empty handoffs appear as `(empty)`. The assembler excludes the task's own handoff, parent specs, indirect ancestors, unrelated tasks, chat histories and Git diffs.
