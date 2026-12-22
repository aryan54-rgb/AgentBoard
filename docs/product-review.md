# AgentGraph product and engineering review

**Recommendation** — Make the board a place to finish and hand off work. The graph already tells someone which tasks depend on each other. The biggest remaining question is whether the next agent will actually have the instructions, files and runner it needs. Prove this with the expense tracker before adding more providers, automated retries or merge automation.

## Status since this review

| Finding | State |
| --- | --- |
| 1. Instructions lost in planning | **Fixed.** Each generated file must round-trip with its spec and checklist intact, and the planner prompt asks for `###` or deeper headings. A refused plan writes nothing. There is no editable draft yet. |
| 2. Readiness versus launch | **In part.** Run refuses a runner without live support before any run-start event, and each card has an agent picker. Executable, lock, branch and base checks are still open. |
| 3. Verifiable handoffs | Open. |
| 4. Review loop | **In part.** Each card shows one next action. A successful run shows its output and keeps **Run again** inside the result. Durable run records and the review panel are still open. |
| 5. Stale plans | **Fixed** for edits made while the provider runs: the graph is reread before writing. Writers in different processes are not serialized. |
| 6. First session | **In part.** One server serves the installed bundle for every listed project. **Create task** without Claude is still open. |
| 7. Attachments | Open. |
| 8. Startup, disconnects, stalls | **In part.** A taken port exits at once (tested). The board refetches after reconnecting, shows when it is offline and keeps the last good graph on errors. Runner timeouts and cancellation are still open. |

## What works

Keep Markdown as the editable source of truth. The parser understands code blocks and checklist structure, the graph detects cycles without recursive traversal, and the CLI defaults to a preview. Worktree checks protect dirty checkouts, including ignored files on removal. Obsidian sync checks for edited views. These choices make local work inspectable and recoverable. Preserve them as the board gains editing controls.

## What the current workspace reveals

Snapshot at main `64bee59`, including uncommitted changes. Local observations can change and are separate from the two tracked sample tasks.

| Task | What AgentGraph reports | What Git and the task files show | Better next action |
| --- | --- | --- | --- |
| demo-catalog | Planned, ready, 0/2 | The checkout was locked. Its recorded PID was absent at inspection. An untracked `examples/catalog.csv` had the specified header and two three-field records with four-digit years. | Offer **Inspect existing work**. Show the file and lock owner. Verify worker state before any unlock. An absent PID alone cannot prove that all workers stopped. |
| expense-core | Planned, ready, 0/4 | Clean branch with commit `51d0dcf` absent from main. Five branch tests passed. Each side has one unique commit. | Offer **Review branch** with the three added files, test result and missing integration. A clean working directory alone hides this work. |
| expense-ui | Waiting for core | Requires `expenses.js` and is assigned to preview-only Antigravity. | Show both prerequisites now. Offer a supported runner and verify the accepted core revision is available. |
| expense-qa | Waiting for core and UI | Needs both sets of files to test the assembled demo. | Check both accepted revisions against the proposed QA checkout. |

The README documents manual integration and status updates. The gap is that the board gives users little help performing them. Automatically marking a task done on exit would make the problem worse.

## Findings in release order

### 1. Preserve the exact instructions through planning — reproduced

[Planner](../src/planner.ts#L65) inserts generated text directly into the Spec section. The [parser](../src/parser.ts#L22) correctly ends a section at a top-level H1 or H2, as documented. With a stand-in planner returning `Build UI\n\n## Constraints\nNever edit other files.`, the saved task validated. The assembled prompt contained only “Build UI” for the spec. The omitted restriction remained visible in the file.

**Change** — Require H3 or deeper inside generated specs. Round-trip each proposed file through the parser and compare the normalized intended spec, attachments and checklist with the parsed result before writing. Return an editable draft and an explicit error if meaning would be lost. Preserve fenced examples. Warn about unfamiliar top-level sections in manually authored tasks without silently rewriting notes.

**Pass condition** — A heading, code fence, embedded example or attachment cannot silently remove an instruction. Invalid generated content leaves no partial plan.

### 2. Separate dependency readiness from permission to launch — reproduced

[Readiness](../src/dispatcher.ts#L14) considers status and parents. [The server](../src/server.ts#L111) announces a start before dispatch checks the runner. A temporary Antigravity root task was ready, returned HTTP 202 on Run, then immediately reported failure and remained ready. [Automatic planning](../src/planner.ts#L25) explicitly assigns visual work to that runner. The current CLI dry run also omitted the existing catalog lock. These are predictable failures.

**Change** — Share a read-only launch check across CLI, board and plugin. Keep graph eligibility separate. Report runner support, executable detection, missing memory, checkout lock or edits, existing branch changes, and base revision. Distinguish unknown authentication from verified availability. Check again at execution and retain the Git lock. Avoid running Git once per card during every graph refresh. Use a shared snapshot and check details on selection.

**Pass condition** — Unsupported runners offer **Preview** and **Change runner**. A known blocker returns a structured refusal before a run-start event. An existing result opens review first. Manual rerun remains available after inspection. Auto-routing uses enabled live adapters unless the user requests preview tasks.

### 3. Make handoffs carry verifiable code dependencies — observed in workspace

[Context](../src/context.ts) passes direct summaries. [Worktree creation](../src/worktrees.ts#L95) uses HEAD or resumes the existing branch. Marking core done in Markdown would satisfy its status check even though main lacks the module the UI imports. A previously created child branch can stay behind after main advances.

**Change** — On review, record whether the parent supplies a decision or code. For code, capture the accepted integration commit, including the resulting commit after a squash. Verify it is an ancestor of the actual candidate child revision. For decision-only work, show the handoff without demanding a code commit. Explain missing revisions and let the user choose integration or an explicit reviewed exception. Never silently reset an existing checkout.

**Pass condition** — Test a decision-only parent, unmerged parent, integrated parent, stale existing child and two-parent QA task. A child cannot be described as ready for live execution while required code is known to be missing.

### 4. Close the review loop across CLI, browser and Obsidian — reproduced in part

The [server](../src/server.ts#L82) stores one run per task in memory. CLI and plugin runs bypass this map. The [card](../web/src/TaskNode.tsx#L39) does not expose successful output. Rendering the card with simulated run states produced “Ready to run / Running” and “Ready to run / Exited OK — review / Run”. The [mock server](../web/mock-server.mjs) clears readiness on launch, masking the mismatch with the real API.

**Change** — Keep authored task status separate from run history. Give one next action precedence on each card. Open a side panel on selection with three views.

| View | Contents | Primary action |
| --- | --- | --- |
| Before launch | Prompt, selected memory, parent decisions, runner, checkout, base revision and quota notice | Preview, then confirm live run |
| During work | Elapsed time, last activity, bounded output and checkout path | Inspect or cancel |
| Review | Branch changes since base, staged, unstaged and untracked files, test evidence, checklist and editable handoff | Save review or request changes |

Start with small, ignored local run records shared by all entry points. Store run ID, task ID, input revision, runner, timestamps, base and result revisions, exit state and worktree. Avoid retaining full prompts and logs by default. Keep older results linked to their original inputs after edits. Save Markdown changes only after checking the file version, preserving unrelated notes. On restart, reconcile unfinished records with Git and show uncertain states as needing inspection.

**Pass condition** — Start a fake run from the CLI, reopen the server, review its files from the board, edit the task externally, then attempt to save. The external edit survives. A successful exit alone never releases a child.

### 5. Revalidate plans against current files — reproduced

[Planning](../src/planner.ts#L76) loads the graph before awaiting Claude. In a temporary directory I renamed the sole parent from `first.md` to `first.bak` while the planner was pending. The planner returned success and wrote `second.md`. The next load failed with “Task second references missing parent first”. The board clears all cards on a graph error.

**Change** — Reload the graph and filename map after generation. Revalidate immediately before writing, serialize cooperating writers across processes and detect intervening external edits. Keep exclusive creates. Preserve the draft on conflict. Show the last valid graph read-only with a stale-data warning and the offending filename where known.

**Pass condition** — Renaming or removing a parent while planning produces an actionable conflict and no orphan task. Exercise concurrent CLI and board planning as well.

### 6. Make the first session useful without credentials — source review

The [design brief](canvas-design.md) describes saving one task. The current [dialog](../web/src/NewTaskDialog.tsx) always calls Claude to plan up to five. Runner override controls execution only. The board launches live work immediately, while the CLI previews by default and Obsidian asks for confirmation.

**Change** — Split **Create task** from **Plan with Claude**. Let the former save one validated Markdown task locally. Let the latter preview proposed tasks, dependencies and runner assignments before writing. Label provider usage at the action. Bind live confirmation to the reviewed prompt and base revision so a changed task prompts another review. Serve the installed web bundle from the application location while resolving tasks against the selected project. Currently a second repo needs a copy of web/dist and the plugin expects a local CLI build.

**Pass condition** — In a fresh Git repo without provider credentials, initialize, create a task, link a parent and inspect the exact prompt using the board. Neither a provider request nor a checkout is required.

### 7. Clarify attachment delivery — source review

[Uploads](../src/server.ts) save images under the original project's assets directory. Only the first generated spec receives links. The planner receives text, and an uncommitted image does not appear in a fresh Git worktree. A task-relative Markdown link also lacks a base directory when pasted into a prompt.

**Change** — Label attachments as local references until delivery is supported. Let users assign them to the relevant tasks after planning. Validate count, type and encoded request size before upload. Resolve selected files for the actual runner, display what will be sent and report missing inputs before launch.

**Pass condition** — Paste an image for task two of three. A stand-in runner can read exactly that asset from its execution context, or the UI explicitly explains why it cannot. Cancel leaves no files.

### 8. Recover cleanly from failed startup, disconnects and stalled providers

- **Reproduced** — With a port already occupied, the CLI printed EADDRINUSE and remained alive until the 2.4-second test timeout killed the test child. [Startup](../src/server.ts#L206) allocates the watcher and interval before listen succeeds. Allocate after binding or clean up on rejection. Assert a prompt nonzero exit in a subprocess test.
- **Source review** — [Board updates](../web/src/App.tsx#L38) refetch on messages only after the initial load. Refetch on reconnect, show offline state, discard older responses and handle non-OK HTTP responses. Test a missed exit event during a disconnect.
- **Source review** — [Runner](../src/runners/process.ts#L13) buffers output with a 16 MiB limit and has no timeout or cancellation path. Stream bounded activity, support cancellation and timeouts for planning and execution, verify the process has stopped before releasing the lock, and preserve edits. Test hangs, excessive output and interrupted shutdown with stand-ins.

## Performance and release checks

On this Windows machine with Node 24.19.0, I measured localhost GET /api/graph using synthetic chains of small Markdown files, one warm-up and five sequential requests per size. Median response times were **8 ms for 5 tasks, 71 ms for 100, and 288 ms for 500**. These are local API timings, excluding browser rendering and provider calls.

The server synchronously rereads and parses every task on each fetch. Both readiness and [web layout](../web/src/layout.ts) repeatedly search arrays. Index tasks by ID, reuse parsed unchanged files, coalesce refreshes and keep activity updates separate from graph invalidations before streaming logs. Benchmark again with wide graphs and long error messages. Fixed 220 px rows may overlap expanded cards. Move long diagnostics to the detail panel.

**Checks performed** — Backend and frontend type checks passed. All 40 project tests and five separate expense-core tests passed. Production web build succeeded with a nonblocking React compiler runtime directive warning. Current graph validated with five tasks. Additional checks used stand-in planners, an isolated local API, component rendering, disposable files and read-only Git inspection. No live provider calls, full browser interaction or Obsidian desktop session were used. This review covers the working tree. Several Obsidian modules and tests are untracked, so confirm the intended files are included before release.

**Release gate** — Run clean install, both type checks, tests and web build on Windows and Linux. Add a browser walkthrough with the real server and fake providers. Cover keyboard task creation, blocked launch, concurrent jobs, review, external edits and reconnect. Test the packaged app from a second repository.

## Recommended first milestone

1. Fix planner round-trip validation, stale graph writes and failed startup cleanup. These are bounded changes with reproducible tests.
2. Ship shared launch checks, a prompt preview and one clear next action per card. Include the existing catalog lock and expense branch as test scenarios using disposable fixtures.
3. Add durable run records, a review panel and accepted-revision checks. Demonstrate core → UI → QA with a supported stand-in runner and a server restart halfway through.

Measure whether a first-time user can complete that chain without guessing which branch contains the work, losing a handoff, or accidentally starting a second run. That is the strongest demonstration of the product's value.
