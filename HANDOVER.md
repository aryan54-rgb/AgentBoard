# Handover

Snapshot: code at `441c563` on `main`, 22 December 2026, with nothing left uncommitted. All 55 tests pass on Windows with Node 24.19.

## What AgentGraph is now

AgentGraph is one local app with two views and one shared project list.

- **Task canvas.** Shows the Markdown tasks in `.agentgraph/tasks/` as a dependency graph. Each card can run its task in its own Git worktree, switch its agent, or hand itself to the team.
- **Agent teams.** A lead (Claude by default) splits a goal into one to three jobs. Codex or AGY workers run them in parallel worktrees, and the lead reviews the reports. Each role can name a model and effort, and the lead picks an effort per job.
- **`agentgraph do "goal"`.** The same flow from any project's terminal: plan, confirm, run, review. Each step is logged to `.agentgraph/delegations.md`. This is the main direction now: **one agent that delegates**. Judge new work against it.

Until this session the canvas (port 4173) and Teams (port 4174) were separate apps with separate servers and history. They are now one server, one window and one desktop shortcut.

## Run it

```powershell
npm ci
npm run build
npm run build:web
npm run agentgraph -- serve                      # this folder
npm run agentgraph -- serve "D:\work\app" "D:\work\api" --port 4180 --app
```

Open <http://127.0.0.1:4173>. `team serve` is an older name for `serve`. `--app` opens an Edge app window.

**Desktop shortcut.** The shortcut named **AgentGraph** runs `%LOCALAPPDATA%\AgentGraph\AgentGraph.exe "<repo>"`. That exe is built from [scripts/AgentGraphLauncher.cs](scripts/AgentGraphLauncher.cs); the README has the compile command. Each double-click rebuilds if the sources changed and replaces a server running an older build. It then opens an Edge app window with its own profile, and stops the server it started when that window closes. A run or delegation in progress keeps the server alive. The README's *Desktop window* section has the details and a manual stop command.

## Check your work

```powershell
npm run check        # backend types
npm run check:web    # frontend types
npm test             # builds, then 55 Node tests (no provider credentials needed)
npm run build:web
```

To work on the UI without the backend, run `$env:PORT=4191; node web/mock-server.mjs` from the repo root. It serves `web/dist` with fake tasks in every run state.

## Where things live

| File | Role |
| --- | --- |
| [src/server.ts](src/server.ts) | The one HTTP server: graph, events, plan, run, runner and team routes for every project. Board routes take `?project=N`. Team POSTs name the project by its root path. |
| [src/cli.ts](src/cli.ts) | Commands. `serve` parsing sits at the top of `main`. |
| [src/team.ts](src/team.ts) · [src/teamApi.ts](src/teamApi.ts) | Roles and delegations, stored in `<git dir>/agentgraph/team.json`. A plan may carry the canvas `task` it came from. |
| [src/planner.ts](src/planner.ts) | Turns an idea into task files. It round-trips each file and rereads the graph after the provider replies. |
| [src/dispatcher.ts](src/dispatcher.ts) | Readiness, `missingRunner`, and live dispatch into worktrees. |
| [web/src/App.tsx](web/src/App.tsx) | The app shell (sidebar, project switch, team polling) and `Board`, the canvas. |
| [web/src/TaskNode.tsx](web/src/TaskNode.tsx) | A task card: agent picker, Run, Delegate, the linked delegation and the run result. |
| [web/src/Teams.tsx](web/src/Teams.tsx) | The agent teams view: composer, roles and delegation detail. |
| [web/src/styles.css](web/src/styles.css) · [web/src/teams.css](web/src/teams.css) | One dark theme. `teams.css` reuses the canvas tokens. |
| [scripts/](scripts/) | The Windows double-click launcher (C#). |
| [docs/product-review.md](docs/product-review.md) | Known gaps. Its status table says which findings are fixed. |

[README.md](README.md) documents the HTTP API, CLI and troubleshooting. [AGENTS.md](AGENTS.md) lists the provider-safety rules, and `tests/provider-safety.test.ts` enforces them.

## What changed this session

**Unification**
- `f44f731` One server for the canvas and teams of every listed project. Teams open lazily, so a folder without Git still gets its canvas. It adds `POST /api/tasks/:id/runner` and puts `spec` in the graph payload.
- `e256838` A delegation can record the canvas task it came from.
- `dafc14e` One React shell with a sidebar for views, projects and delegations. Each card gets an agent picker, **Delegate to team** and a status link to its delegation. Both views stay mounted.
- `7fbb20d` One launcher. The Desktop now has a single shortcut.
- `ae52153` Docs for the above.

**Fixes from the product review**
- `8e054b6` Planner: refuse a spec that would lose text at a `#` or `##` heading, and recheck the task files after the provider replies.
- `799a600` Test that `serve` exits at once when its port is taken.
- `7170158` Run refuses a runner with no live support before any run-start event.
- `f4926ed` One next action per card. A successful run shows its output, with **Run again** inside the result.
- `f7cfc01` Refetch after reconnect, show offline state, drop stale responses, keep the last good graph on errors.
- `4a2372d` The canvas zoom icons show again.

**The delegating agent**
- `fd6e20d` A CLI can take its prompt as an argument.
- `81a2e5d` Per-role model and effort, and a per-job effort chosen by the lead. This also fixed AGY jobs, which had been running with no prompt.
- `618e7f1` A delegation log in `.agentgraph/delegations.md`.
- `cf971a4` `agentgraph do`, plus `--model`/`--effort` on `team role`.
- `7d8289e` Model and effort in the role editor.

**Fixes from an independent code review**
- `a518341` A failed checkout snapshot no longer blanks team data.
- `677c4d3` The agent picker saves once, where the user stops. Focus follows Delegate. Goals over 12,000 characters are flagged.
- `a00c737` · `f29c50c` The mock server matches the real API.
- `a4ed13b` · `441c563` Docs: review status, and the launcher with its windowless server.

**Launcher (after the handover was first written)**
- `8f088b9` The launcher rebuilds stale sources, replaces stale servers, opens its own app window and stops its server when the window closes.
- `e868432` Removed the duplicate PowerShell launcher.

## How it was verified

- Type checks, 55 tests and the web build after every commit.
- Headless Edge driven over the DevTools protocol, against a scratch copy of these tasks and the mock server. Checked so far:
  - switching views and projects;
  - Delegate, including the prefill, the link and focus;
  - the agent picker, which rewrote exactly one line of the task file;
  - every card run state;
  - a reconnect after killing the server;
  - the length limit.
- An independent review of the whole diff found six minor issues. All are fixed above.
- The real shortcut was run once. It started the new server and served the current bundle with this repo's five tasks.
- The new launcher was run against this repo. It rebuilt after a source change, replaced a server started before the build, and stopped its server when its window closed. A second double-click reused the open server.

**Not tested:** Linux, the Obsidian plugin against the merged server, the launcher's error dialogs, and any live provider call (planning, runs or team jobs).

## Open work, in suggested order

These follow the status table in [docs/product-review.md](docs/product-review.md).

1. **Launch checks (finding 2).** Before Run, report a missing executable, a locked or dirty checkout, existing branch changes and the base revision. Share one check across the CLI, board and plugin.
2. **Durable run records and a review panel (finding 4).** Run state lives only in server memory and a restart clears it. CLI and plugin runs never reach the board.
3. **Verifiable handoffs (finding 3).** A child task can be marked ready while its parent's code is not on its base.
4. **Create task without Claude (finding 6).** Today **+** always calls the planner.
5. **Runner timeouts and cancellation (finding 8).** A hung provider CLI hangs its run forever.
6. **Attachment delivery (finding 7)** and a **cross-process plan lock (finding 5)**.
7. **Antigravity on Run.** It is still preview-only. Delegating to the AGY team role is the workaround.
8. **`do` has not run against real providers yet.** Try it on a small goal. Watch the AGY argument-length limit: on Windows the prompt must fit in about 32,000 characters.

**Not built on purpose.** An earlier suggestion asked for Dashboard, Shared Memory, Run History and Settings pages. They were left out because the canvas and teams views cover running work and provider switching. Run History depends on item 2.

## Gotchas

- **React Flow node visibility.** React Flow sets `visibility: visible` inline on every node. You can't hide the canvas with `visibility`. The teams view is an opaque layer on top, and the canvas gets `inert`.
- **React Flow styles.** They sit in a CSS `@layer`, so any unlayered rule such as `button { padding }` beats them. Set explicit values on `.react-flow__*` classes.
- **`<select>` on Windows.** In Chromium on Windows, arrow keys on a closed `<select>` fire `change` on every press. That is why the agent picker waits 600 ms before saving.
- **Changing the agent.** The agent picker rewrites only the `runner:` line. It re-parses the result before an atomic rename, and refuses while the task is running.
- **Project ids.** Board routes use the project's index and team POSTs use its root path. Change them together if you change either.
- **Line endings.** Git prints LF→CRLF warnings on every commit here. They are harmless.

## Conventions

- **Commits.** One small commit per step, made only after `npm run check` and `npm test` pass. Commits end with a `Co-Authored-By` trailer.
- **Provider safety.** Never wrap or retry provider CLIs. Never read their auth files. Keep the server on `127.0.0.1` and frontend fetches under `/api/`. See [AGENTS.md](AGENTS.md).
- **Subagents.** In this Claude Code setup the `general-purpose` subagent was configured with a model that no longer exists. Pass an explicit model when launching one.

## Machine state at handover

- No AgentGraph server is running. Open one with the Desktop shortcut.
- The launcher's Edge profile lives in `%LOCALAPPDATA%\AgentGraph\edge`.
- `%LOCALAPPDATA%\AgentGraph` holds backups of the replaced launcher (`AgentGraph-before-unified.exe`) and the removed Board shortcut (`AgentGraph Board-before-unified.lnk`).
