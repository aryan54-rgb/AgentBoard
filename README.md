# AgentGraph

AgentGraph reads Markdown tasks, computes dependency order and checklist progress, and prepares a focused prompt for each task. It runs locally with Node.js 24+, npm and Git. The default runner prints the prompt without calling a model or creating a checkout.

## Try the sample graph

Run these commands from the project root. The repository includes two [sample tasks](.agentgraph/tasks/).

```sh
npm ci
npm run check
npm test
npm run agentgraph -- validate
npm run agentgraph -- list
npm run agentgraph -- context demo-catalog
npm run agentgraph -- run demo-catalog --dry-run
```

`npm test` builds the TypeScript sources and runs the Node test suite. After editing the source, use `npm run build` to refresh the CLI in `dist/`.

The list should show `demo-format` as done at **2/2** and `demo-catalog` as ready at **0/2**. The preview includes the CSV header from the parent handoff. The dry-run label goes to stderr so the prompt on stdout matches `context`.

## Commands

Use `npm run agentgraph -- <command>` here. To manage another project, run `node /absolute/path/to/dist/src/cli.js <command>` from that project's root. A global install is optional.

| Command | Behavior |
| --- | --- |
| `init` | Create `.agentgraph/tasks/` if needed, keeping existing files. |
| `validate` | Check every node, reference and dependency cycle. |
| `list` | Print tasks in dependency order with status, runner, progress and readiness. |
| `context <id>` | Print the scoped prompt for any task, including blocked tasks. |
| `plan "<idea>" [--runner <name>]` | Ask Claude to split an idea into 2-5 validated task files. Writes nothing on invalid output. |
| `run <id> [--dry-run]` | Preview the mock dispatch. This is the default. |
| `run <id> --execute` | Run the selected live CLI in an isolated checkout. |
| `serve [--port N]` | Serve the local API and web UI on 127.0.0.1 (default port 4173). |
| `worktree create <id>` | Prepare or reuse a clean task checkout without starting an agent. |
| `worktree list` | Show registered checkouts matching current task paths and branches. |
| `worktree remove <id>` | Remove a clean, unlocked checkout and keep the branch. |

## Worktree walkthrough

Git needs a committed snapshot for worktrees. Review and commit the files you want in that snapshot before this step. Validation, context, previews and all tests work even before the first project commit.

```sh
npm run agentgraph -- worktree create demo-catalog
npm run agentgraph -- worktree list
git -C ../wt-demo-catalog status --short --branch
npm run agentgraph -- worktree remove demo-catalog
```

The first checkout starts from `HEAD`. Recreating a checkout resumes the existing `feat/demo-catalog` branch. Uncommitted changes in the source project and code on other branches do not automatically appear in the worktree. Integrate any parent code needed by the child before starting its branch. Task status and handoffs come from the project where you invoke the CLI.

Cleanup refuses mismatched, locked or dirty checkouts, including untracked and ignored files. Review any files reported before retrying. Remove a task's checkout before deleting its Markdown file. Use `git worktree list` to inspect all registrations.

## Live execution

Use only in a trusted project. Review the prompt and project rules first. The following command **invokes the configured provider CLI** and may consume account quota or incur charges according to that CLI's configuration.

```sh
npm run agentgraph -- run demo-catalog --execute
```

- A task can start when its status is `planned` or `queued` and all direct parents are `done`. Readiness describes these conditions. Executable availability and Git state are checked separately.
- The runner needs an authenticated executable on `PATH`. On Windows, use native executables. Claude runs `claude -p --no-session-persistence`. Codex runs `codex exec --sandbox workspace-write --ephemeral -`. Both receive the prompt on stdin with the worktree as their working directory. Antigravity supports previews only.
- AgentGraph has no service, database or provider API client. The external CLI inherits your environment, may read additional project files, and may contact its provider. A worktree isolates changes but shares the Git repository and user permissions.
- Git locks the checkout for the run. Normal success and failure release the lock. If interrupted, check `git worktree list --porcelain` and verify the worker has stopped before using `git worktree unlock ../wt-demo-catalog`.
- The CLI prints the result and leaves edits for review, including partial work after a failure. Review the diff and update the canonical task's checklist, status and handoff manually. AgentGraph never automatically commits, merges, retries or deletes branches.

## Code map

The [canvas design brief](docs/canvas-design.md) describes the planned visual workspace and its keyboard, file and execution behavior.

The [task contract](docs/task-schema.md) is implemented in [schema.ts](src/schema.ts), [parser.ts](src/parser.ts) and [dag.ts](src/dag.ts). The [CLI](src/cli.ts) uses the [context assembler](src/context.ts), [dispatcher](src/dispatcher.ts) and [worktree manager](src/worktrees.ts). To add a live adapter, implement [Runner](src/runners/types.ts) and register it in the dispatcher. Tests use disposable repositories and stand-in processes.
