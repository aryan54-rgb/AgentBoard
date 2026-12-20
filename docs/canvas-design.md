# AgentGraph canvas design brief

The canvas should let someone answer three questions at a glance. What can I start? What is running? Which task is blocking the next one?

## Workspace

Use Linear's dark, keyboard-first interface as a visual reference and Obsidian Canvas or React Flow as the interaction reference. Give the graph most of the window. Use a near-black background, slightly lighter cards, fine borders and a visible focus outline. Reserve strong color for selection, status and the primary action.

- **Tracks** sit in a horizontal row of pills along the top. Start with All. Filtering changes the view and preserves dependencies, including prerequisites outside the selected track.
- **Canvas** supports pan, zoom, moving cards and bringing the graph back into view. Draw smooth, directional curves from parent to child. Highlight the selected card's incoming and outgoing paths.
- **Cards** lead with the task title. Show a compact `completed/total` badge, runner and readable status. Keep full specs, handoffs and logs available on demand. Status must remain clear without color or animation.
- **New Task** opens from a floating `+` button. Keep it reachable when the canvas is empty or zoomed out.

## Keyboard and image capture

Center the New Task dialog and focus its first field. Keep keyboard focus inside the dialog until it closes. Restore focus to the invoking control on dismissal.

| Input | Expected result |
| --- | --- |
| Tab / Shift+Tab | Move between controls with a visible focus indicator. |
| Ctrl+V | Preview a clipboard image as a removable attachment. Ordinary text pastes into the focused field. |
| Ctrl+Enter | Validate and save one task. Keep the draft visible if saving fails. |
| Escape | Dismiss the dialog without creating a task. |

## Local data and execution

Keep one readable [Markdown task](task-schema.md) per card in `.agentgraph/tasks/`. Derive edges from `parent_ids` and progress from the Checklist section. A manual edit and a canvas edit must produce the same graph in the CLI.

The proposed track field is optional YAML `track`. Existing files remain visible in All. Store pasted images locally in `.agentgraph/assets/` and reference them with relative Markdown links from the task. Canceling a draft should leave no files behind.

Reuse the dispatcher for explicit live runs. Each task runs in its own Git worktree. Stream start, activity and exit events to the matching card by task ID. A failed run should preserve edits and show the failure. Successful process exit leaves completion subject to review. Progress remains a count of checked items.

## First walkthrough

1. Open the two sample tasks. Confirm an arrow runs from `demo-format` at **2/2** to `demo-catalog` at **0/2**.
2. Create a task with a pasted screenshot using the keyboard. Reopen its Markdown file and check the relative image link. Verify the graph with `agentgraph validate`.
3. Check a box in a text editor and confirm the card and `agentgraph list` agree. Switch tracks and verify the dependency is intact.
4. Run two independent tasks with local test runners. Confirm their events stay on the correct cards, including when one fails. Confirm the main checkout is unchanged by either worker.
