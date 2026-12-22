<div align="center">

# AgentGraph

**Plan work in Markdown, see what’s ready, and run coding agents in separate Git worktrees.**

![Node.js](https://img.shields.io/badge/Node.js-24%2B-35785B?style=for-the-badge&logo=nodedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-242936?style=for-the-badge&logo=react)
![Vite](https://img.shields.io/badge/Vite-8-6359BD?style=for-the-badge&logo=vite&logoColor=white)

[Quick start](#quick-start) · [Web board](#web-board) · [Obsidian](#obsidian-workspace) · [Task format](#task-format) · [CLI](#cli-reference) · [Live runs](#live-runs-and-worktrees) · [API](#local-api) · [Development](#development)

</div>

---

AgentGraph turns a directory of Markdown files into a dependency graph. Each task names its prerequisites, records what needs to be done, and leaves a short handoff for the next agent. The CLI and web board read the same files, so you can review task changes alongside code in Git.

The included example starts with a decision about a file format. The next agent needs the agreed header to write the catalog. It gets that decision directly in its prompt.

```mermaid
flowchart LR
    A["demo-format · done · 2/2"] -->|"UTF-8 CSV · title,author,year"| B["demo-catalog · ready · 0/2"]
    B --> C["Preview the prompt"]
    B --> D["Run Codex in wt-demo-catalog"]
    D --> E["Review the files and write a handoff"]
```

## Daily work with a team

To delegate from any project's terminal, run `agentgraph do "<goal>"` (install it with `npm link`; see [docs/teams.md](docs/teams.md)). The lead plans, you confirm, workers run with the model and effort chosen for each job, the lead reviews, and an entry is added to `.agentgraph/delegations.md`.

The task canvas and [agent teams](docs/teams.md) share one window, one server and one project list. Choose **Agent teams** in the sidebar for a Claude lead, Codex workers and AGY in one project or across multiple trusted Git repositories. Set roles, review assignments, launch independent workers and resume failed jobs in place. On the canvas, **Delegate to team** turns a task card into a team goal and the card then shows that delegation's status. Team history lives in the Git directory, separate from the Markdown tasks.

## Quick start

Install **Node.js 24 or newer**, **npm**, and **Git**. The sample walkthrough needs no provider account.

```sh
git clone https://github.com/aryan54-rgb/AgentBoard.git
cd AgentBoard
npm ci
npm run build
npm run agentgraph -- validate
npm run agentgraph -- list
```

A clean clone reports `Valid DAG (2 tasks)`. The two rows show how progress and readiness differ.

| Task | Status | Runner | Progress | Ready |
| --- | --- | --- | --- | --- |
| [demo-format](.agentgraph/tasks/demo-format.md) | done | claude | 2/2 | No |
| [demo-catalog](.agentgraph/tasks/demo-catalog.md) | planned | codex | 0/2 | Yes |

Inspect what Codex would receive, then preview the dispatch.

```sh
npm run agentgraph -- context demo-catalog
npm run agentgraph -- run demo-catalog --dry-run
```

Both print the same prompt to standard output. Look for the line `Use UTF-8 CSV with the header` in the final section. The dry run also prints the runner and checkout path to standard error. Neither command creates a checkout or contacts a provider.

### Open AgentGraph

```sh
npm run build:web
npm run agentgraph -- serve
```

Visit [http://127.0.0.1:4173](http://127.0.0.1:4173). Stop the server with **Ctrl+C**. Use `serve --port 4180` if the default port is busy. To switch between several projects in the same window, list their roots: `serve "D:\work\app" "D:\work\api"`. `team serve` is an older name for the same command.

### Desktop window (Windows)

Add `--app` to open AgentGraph in a chromeless Microsoft Edge window instead of a browser tab. Without Edge, it only prints the URL.

```sh
npm run agentgraph -- serve --app
```

For a double-click launcher, create a shortcut with target `node "<repo>\dist\src\cli.js" serve --app` and **Start in** the project folder that contains `.agentgraph/`. Run `npm run build` and `npm run build:web` first. Closing the console window stops the server; closing the app window does not.

[scripts/AgentGraphLauncher.cs](scripts/AgentGraphLauncher.cs) builds a double-click app instead. Compile it with the .NET Framework compiler, then point a shortcut at the exe with the AgentGraph folder as its only argument.

```powershell
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /out:"$env:LOCALAPPDATA\AgentGraph\AgentGraph.exe" /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Management.dll /r:System.Drawing.dll scripts\AgentGraphLauncher.cs
```

On each double-click it:

- runs `npm run build` and `npm run build:web` if any source is newer than the build;
- replaces a server on port 4173 that started before the current build, unless a run or delegation is in progress there;
- starts `serve` without a console if nothing is listening;
- opens an Edge app window with its own profile, or the default browser without Edge;
- stops the server it started when that window closes, unless work is still running.

A second double-click reuses the open server. To stop a leftover server by hand:

```powershell
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object CommandLine -match 'cli\.js"? (team )?serve' | ForEach-Object { Stop-Process -Id $_.ProcessId }
```

> [!IMPORTANT]
> The CLI’s `run` command defaults to a preview. **Run** on the board starts a live dispatch immediately. **Plan** and the CLI’s `plan` command invoke Claude. These actions can use provider quota and incur charges.

## Web board

The canvas lays out tasks from left to right by dependency depth. Each card shows its agent, status, checklist count, and readiness. A blocked card names the prerequisites it is waiting for. The sidebar switches between the canvas and agent teams, between projects, and opens any delegation.

| To do this | On the board |
| --- | --- |
| Trace a dependency | Select a card to highlight incoming and outgoing arrows. |
| Focus on one area | Select a track. Prerequisites from other tracks stay visible but dimmed. |
| Rearrange the graph | Drag cards, pan, zoom, or choose **Fit view**. Dragged positions reset on reload. |
| Plan new work | Press **+**, describe the goal, and optionally choose **Adv → Runner override**. Submit with **Plan** or **Ctrl/Cmd+Enter**. **Esc** closes an idle dialog. |
| Check a run | Watch for **Running**, **Exited OK — review**, or **Failed — details**. Expand a result to see the output or diagnostic. **Run again** sits inside a successful result so a finished run is not repeated by accident. Run refuses a runner without live support before anything starts. |
| Assign an agent | Pick claude, codex or antigravity on the card. AgentGraph rewrites only the `runner:` line of that task file. Antigravity stays preview-only for **Run**; delegate the task to an AGY team role instead. |
| Hand a task to the team | Choose **Delegate to team**. The goal opens prefilled with the title and spec for review before **Plan**. The card then links to that delegation and shows its status. |

Edit task content, checklists, and dependencies in your editor. The server watches `.agentgraph/tasks/` and tells the board to reload the graph when files change. The latest run result lives in server memory. Restarting the server clears it and leaves the Markdown intact.

## Obsidian workspace

After building the CLI, run this from the project root.

```sh
npm run agentgraph -- obsidian sync
```

In [Obsidian](https://obsidian.md/), choose **Open folder as vault** and select the **`.agentgraph`** directory printed by the command. Open **Dashboard.md** to see checklist progress and jump to a handoff. The CLI, board, and Obsidian all use the same files in `tasks/`. No plugin is required to edit them.

| Open | What you can do |
| --- | --- |
| `Workflow.canvas` | Follow arrows from prerequisites to dependent tasks. Duplicate the canvas before creating a custom layout. |
| `Tasks.base` | Switch between open and all tasks, sort by priority, and edit properties with the Bases core plugin. |
| `Templates/Task.md` | Copy into `tasks/`, rename to `<id>.md`, and replace every occurrence of `new-task` with your ID. |
| `Memory/` | Keep architecture notes, decisions, and lessons. Select specific notes per task. |
| `Agents/` | Keep personal reference notes for each runner. These stay outside the assembled prompt. |

For example, use these properties in a task that depends on the sample catalog.

```yaml
parent_ids: ["[[tasks/demo-catalog]]"]
priority: high
memory: [Decisions]
```

Quoted links give Obsidian a connection in Graph view and AgentGraph a dependency. Plain IDs still work. New plans use links for matching task filenames once the vault has been initialized. Edit `parent_ids` to change execution order. Moving cards or drawing arrows in Canvas has no effect on the graph.

**Refresh** with `obsidian sync` after changing tasks. The dashboard and canvas are snapshots. The web board watches task files directly. Sync creates missing starter notes, preserves existing notes, and refuses to replace edited views. If a view conflicts, rename your copy and sync again. Keep ordinary notes outside `tasks/`, where every Markdown file must be a valid task.

### Optional desktop plugin

For a trusted checkout with Node.js 24+ on the desktop app’s PATH and the built CLI at `dist/src/cli.js`, run the following command.

```sh
npm run agentgraph -- obsidian install-plugin
```

Enable **AgentGraph** under **Settings → Community plugins** in this vault. Open the command palette and search for **AgentGraph**. You can validate the graph, refresh views, preview a saved task’s prompt, open an already running board on port 4173, or confirm a live task run. The plugin calls the local CLI, so the web server does not track plugin runs. Review selected memory and project rules before confirming.

The [plugin source](obsidian-plugin/main.js) lives in this repository. Installation copies it into the vault without enabling it. To upgrade, move the previous plugin directory outside the vault before reinstalling. Git ignores local plugin settings and generated views. Review memory and task notes before committing them.

## Task format

Save one UTF-8 Markdown file per task directly under `.agentgraph/tasks/`. Use the ID as the filename for easy lookup. The YAML `id` determines identity.

For example, save this optional third task as `.agentgraph/tasks/demo-check.md` in the sample project.

```markdown
---
id: demo-check
title: Verify the two-book catalog
status: planned
runner: codex
track: qa
parent_ids: [demo-catalog]
branch: feat/demo-check
worktree: ../wt-demo-check
---

## Spec

Read examples/catalog.csv without modifying it. Report any row that fails
the agreed format and include the row number in the report.

## Checklist

- [ ] Confirm the header is title,author,year
- [ ] Verify exactly two data rows with three fields and a four-digit year

## Handoff Summary
```

Run `npm run agentgraph -- list` again. The new task is blocked until `demo-catalog` is `done`. You can still inspect `context demo-check` to see what information is missing.

### Fields and sections

| Field | Rules |
| --- | --- |
| `id` | Unique lowercase letters and digits, with single `-` or `_` separators. Quote values that YAML could interpret as numbers or booleans. |
| `title` | Nonempty, single-line string. Quote titles containing YAML punctuation. |
| `status` | `planned`, `queued`, `in_progress`, `review`, or `done`. |
| `runner` | `claude`, `codex`, or `antigravity`. All three support previews. |
| `track` | Optional nonempty, single-line label for board filtering. |
| `priority` | Optional `low`, `medium`, or `high` label. Readiness is unchanged. |
| `memory` | Optional list of note names in `.agentgraph/Memory/`, without extensions. |
| `parent_ids` | Ordered array of distinct direct prerequisites. Use `[]` for a root task. |
| `branch` | Exactly `feat/<id>`. |
| `worktree` | Exactly `../wt-<id>` with forward slashes on every platform. |

Include each of the three headings exactly once, with the capitalization shown. **Spec** needs instructions. **Checklist** and **Handoff Summary** can start empty. Nested checklist items count toward progress. Quoted examples and checkboxes outside the checklist do not count.

**A task is ready when its status is `planned` or `queued` and every direct parent is `done`.** Checking the last box does not change status. A successful run does not mark a task done. Git state and runner availability are checked separately.

### What goes into a prompt

1. Nonempty `AGENTS.md` and `CLAUDE.md` from the project root, in that order.
2. Nonempty memory notes explicitly selected by the task, in list order.
3. The selected task’s ID, title, spec, and checklist.
4. Each direct parent’s handoff in `parent_ids` order. A missing summary appears as `(empty)`.

For `demo-check`, the only parent summary comes from `demo-catalog`. The earlier `demo-format` decision reaches the checker only if you repeat it in the spec or handoff. Include filenames, decisions, checks performed, and unresolved issues that the next task will need.

The assembler omits parent specs, indirect ancestors, the selected task’s own handoff, chat history, and Git diffs. A live CLI can still read files available to it. See the [task schema](docs/task-schema.md) for parsing and validation details.

## CLI reference

From this repository, prefix each command with `npm run agentgraph --`. Use `npm run agentgraph -- --help` for the built-in usage guide.

| Command | Effect |
| --- | --- |
| `init` | Create `.agentgraph/tasks/` and keep existing files. |
| `obsidian sync` | Initialize or refresh the local Obsidian workspace. |
| `obsidian install-plugin` | Copy the optional desktop plugin into the vault. |
| `validate` | Check the entire graph for invalid files, duplicate IDs, missing parents, and cycles. |
| `list` | Show parents before children, with status, runner, progress, and readiness. |
| `context <id>` | Print the assembled prompt for any task. |
| `run <id> [--dry-run]` | Preview dispatch, including any reason the task is blocked. |
| `run <id> --execute` | Launch the configured live runner for a ready task. |
| `plan "<idea>" [--runner <name>]` | Ask Claude to generate task files and optionally override all runner assignments. |
| `do "<goal>" [--yes]` | Plan with the team lead, confirm, run the workers, then have the lead review them. Live: uses provider quota. |
| `serve [project ...] [--port N] [--app]` | Start the local API and serve the canvas and agent teams for each project (default: the current folder). |
| `worktree create <id>` | Prepare or reuse a clean checkout without launching a runner. |
| `worktree list` | List registered checkouts matching current task paths and branches. |
| `worktree remove <id>` | Remove a clean, unlocked checkout and keep its branch. |

### Use the CLI in another repository

Build AgentGraph once. From the target repository’s root, replace the example path with the absolute path to your build.

```sh
node "/path/to/AgentBoard/dist/src/cli.js" init
node "/path/to/AgentBoard/dist/src/cli.js" validate
```

The working directory controls where AgentGraph reads rules and tasks and resolves worktrees. The HTTP server always serves the web bundle built in the AgentGraph folder.

## Planning with Claude

Planning requires an authenticated `claude` executable on `PATH`. The following example makes a live request and writes new task files.

```sh
npm run agentgraph -- plan "Add a CSV importer with row validation and tests" --runner codex
```

Claude runs from the project root and receives the idea plus existing task IDs and titles. The planner requests two to five tasks and accepts one to five valid results. `--runner codex` assigns the resulting work to Codex while Claude still creates the plan. With automatic routing, check for preview-only Antigravity assignments before executing.

AgentGraph validates the combined graph before writing files. It refuses overwrites and rolls back new task files if a write fails. Review the generated specs, dependencies, and checklists before starting a run.

**Image attachments** can be pasted into the board’s planning dialog. The server saves them under `.agentgraph/assets/` and appends Markdown links to the first generated spec. The planner prompt itself contains text only. The API accepts up to eight PNG, JPEG, GIF, or WebP files of up to 5 MiB each, subject to a 16 MiB total JSON body limit including Base64 encoding.

## Live runs and worktrees

Use a trusted repository with a committed snapshot. Install and authenticate the executable for your chosen runner. On Windows, use native executables because the adapters launch processes without a shell.

| Runner | Live invocation |
| --- | --- |
| Claude | `claude -p --no-session-persistence` |
| Codex | `codex exec --sandbox workspace-write --ephemeral -` |
| Antigravity | Preview only. Choose Claude or Codex for execution. |

Both live adapters receive the prompt on standard input and inherit the environment. A Git worktree separates working files but shares the repository and your user permissions. Review the task, project rules, and files accessible to the provider before running it.

### Prepare and inspect a checkout

```sh
npm run agentgraph -- worktree create demo-catalog
npm run agentgraph -- worktree list
git -C ../wt-demo-catalog status --short --branch
```

The first checkout creates `feat/demo-catalog` from `HEAD`. Recreating the checkout resumes the existing branch. Uncommitted files in the main checkout and code on other branches do not appear automatically.

**Dependencies pass summaries, not commits.** If a child needs its parent’s code or assets, integrate them into the child’s starting point before dispatch. For an existing child branch, check that it already contains the required changes.

### Execute and review

The first command below starts a live Codex session. AgentGraph can create the checkout automatically if you skipped the preparation step.

```sh
npm run agentgraph -- run demo-catalog --execute
git -C ../wt-demo-catalog status --short
git -C ../wt-demo-catalog diff
```

1. Inspect changed files and open any new files listed by `git status`. Plain `git diff` omits untracked files. A failed run can leave partial edits.
2. Verify the result against the checklist. For the sample, check the header, record count, and year format.
3. Commit and integrate the changes you want to keep. AgentGraph leaves commits, merges, and retries to you.
4. In the **original project**, update the task’s checklist, handoff, and status. Run `list` to see which children are now ready.
5. Once the checkout is clean, remove it before deleting its task file.

```sh
npm run agentgraph -- worktree remove demo-catalog
```

Removal preserves the branch. Git locks the checkout during execution and AgentGraph releases the lock on normal success or failure.

## Local API

`serve` binds to `127.0.0.1`. Keep it local. The server checks the host and any supplied origin against `localhost` and `127.0.0.1`. There is no account login, and the plan, run and team endpoints can invoke external CLIs. Task routes take `?project=N`, the index of a project in the `serve` list. It defaults to 0.

| Method and path | Request and response |
| --- | --- |
| `GET /api/graph` | Returns `{ tasks }` in dependency order, including progress, readiness, and the latest server run if available. A graph error returns HTTP 200 with `{ tasks: [], error }`. |
| `GET /api/events` | Server-sent events named by the JSON `type` field. Refetch the graph on `graph`, `run-start`, or `run-exit`. |
| `POST /api/plan` | Send `{"idea":"Add CSV export","runner":"codex"}`. Only `idea` is required. Returns `{ created }` with new IDs. One plan can run at a time per server. |
| `POST /api/tasks/<id>/run` | Send `{}` to start live execution. HTTP 202 with `{ id }` means accepted. Blocked or already running tasks return 409. |
| `POST /api/tasks/<id>/runner` | Send `{"runner":"codex"}` to assign the task's agent. Running tasks return 409. |
| `GET /api/team?project=N` | Returns `{ projects, roles, missions }`. Add `&snapshot` for the checkout's branch and changes. A folder without Git returns HTTP 200 with an `error` and no roles. |
| `POST /api/team` | Send `{ "project": "<root from projects>", "action": { ... } }`. See [the team types](src/teamApi.ts). A `plan` action may carry the canvas `task` ID it came from. |

POST requests require `Content-Type: application/json`. Run events report lifecycle changes. The graph retains up to the last 4,096 characters of successful output in memory. There is no live stdout stream. See [the shared API types](src/api.ts) for payloads, including optional plan images.

## Development

### Architecture

```mermaid
flowchart TD
    Board["React canvas and agent teams"] <-->|"JSON + server-sent events"| Server["Node HTTP server"]
    Server --> Team["Team lead and workers"]
    Server --> Graph["Task parser and dependency graph"]
    CLI["CLI"] --> Graph
    Files[".agentgraph/tasks/*.md"] --> Graph
    CLI --> Planner["Claude planner"]
    Server --> Planner
    Planner -->|"Validate and write"| Files
    Graph --> Context["Context assembler"]
    Rules["Project rules"] --> Context
    Context --> Dispatch["Dispatcher"]
    Dispatch --> Preview["Mock runner · print prompt"]
    Dispatch --> Tree["Git worktree"]
    Tree --> Live["Claude or Codex"]
```

| Location | Responsibility |
| --- | --- |
| [src/cli.ts](src/cli.ts) · [src/server.ts](src/server.ts) | Terminal commands, HTTP routes, task file watching, and events |
| [schema.ts](src/schema.ts) · [parser.ts](src/parser.ts) · [dag.ts](src/dag.ts) | YAML validation, Markdown parsing with markdown-it, checklist counting, and graph ordering |
| [planner.ts](src/planner.ts) · [context.ts](src/context.ts) | Generate tasks and assemble individual prompts |
| [dispatcher.ts](src/dispatcher.ts) · [worktrees.ts](src/worktrees.ts) · [runners/](src/runners/) | Check readiness, manage Git checkouts, and invoke processes |
| [team.ts](src/team.ts) · [teamApi.ts](src/teamApi.ts) | Team roles, delegations, parallel workers and lead review |
| [web/src/](web/src/) | React 19, React Flow, the app shell, track filtering, layout, planning dialog and agent teams view |
| [tests/](tests/) | Node test suite with disposable Git repositories and stand-in processes |
| [docs/](docs/) | [Task contract](docs/task-schema.md) and [canvas design brief](docs/canvas-design.md). The brief includes proposed features. |

### Build and test

```sh
npm run check
npm run check:web
npm test
npm run build:web
```

The two checks type-check the backend and frontend separately. `npm test` builds the backend and runs the Node test suite without provider credentials. `npm run build:web` bundles the board into `web/dist/`.

For frontend development, run `npm run agentgraph -- serve` on port 4173 and `npm run dev:web` in a second terminal. Open the URL Vite prints. Its `/api` proxy points to the real local server, so **Plan** and **Run** remain live. After backend edits, rebuild with `npm run build` and restart the server.

To add a runner, implement the [Runner interface](src/runners/types.ts), register the adapter in the dispatcher, and test it with a stand-in executable. For a new runner name, update the schema, CLI options, planner routing, and board selector together.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Missing `dist/src/cli.js` or stale commands | Run `npm run build` from the AgentGraph source directory. |
| “Web UI not built” | Run `npm run build:web` in the AgentGraph folder and check that `web/dist/index.html` exists. |
| Changes do not appear | An older server may still own the port. Open AgentGraph from the desktop launcher, which rebuilds and replaces it, or stop it as shown under [Desktop window](#desktop-window-windows), run `npm run build` and `npm run build:web`, then start `serve` again. |
| Board stops updating | Run `validate`. Fix the first reported file or cycle. If the task directory was created after server startup, restart the server. |
| Ready task fails to launch | Check the runner’s live support, executable on `PATH`, authentication, and whether Git has a first commit. |
| Checkout cannot be reused or removed | Inspect `git worktree list --porcelain` and `git -C ../wt-demo-catalog status --short --ignored`. Mismatched branches, locks, untracked files, and ignored files can prevent cleanup. |
| Interrupted run leaves a lock | Verify the worker has stopped and the lock belongs to that run before using `git worktree unlock ../wt-demo-catalog`. |
