# Daily work with AgentGraph Teams

Start with one goal and one lead. For example, give Claude the architecture decisions, delegate an isolated parser change to Codex and send an independent settings panel to AGY. Save integration tests for the next round if they depend on either result.

## One command from any project

Install the command once from the AgentGraph folder. `npm link` puts `agentgraph` on your PATH.

```powershell
npm ci
npm run build
npm link
```

Then, from the Git root of any project:

```powershell
agentgraph do "Add pagination to the search API and write the client contract"
```

The lead inspects the project and proposes one to three jobs. Each job prints with its worker, model, effort and scope. Nothing launches until you answer **y**; add `--yes` to skip the question, for example in a script. The workers then run in parallel Git worktrees and the lead reviews their reports.

If any job fails, `do` stops before the review, so no more quota is spent. Continue with `team resume` or `team review` (see below).

Every run, resume and review appends an entry to `.agentgraph/delegations.md` in the project. The entry lists each job's worker, model, effort, outcome, changed files and worktree. Nothing is committed or merged for you.

**Choosing models and effort.** Each role may name a model and an effort (`low`, `medium` or `high`). Without them, each CLI uses its own default. The lead also picks an effort for each job: low for mechanical edits, medium for a clear feature or fix, high for hard design. Its pick wins over the role's.

```powershell
agentgraph team role engineer codex "Keep patches small. Run the affected tests." --model gpt-5.1-codex --effort medium
agentgraph team role lead claude "Plan, delegate and check evidence." --effort high
```

You can set the same fields in the app under **Agent teams → Team roles**.

## Open agent teams

Agent teams live in the same AgentGraph window as the task canvas. Run these from AgentGraph after installing dependencies. The second serve example shows how to open several projects on another port. Substitute actual trusted Git roots.

```powershell
npm run build
npm run build:web
npm run agentgraph -- serve
# Or choose projects explicitly
npm run agentgraph -- serve "D:\work\app" "D:\work\api" --port 4180
```

Open the printed URL. By default it is [127.0.0.1:4173](http://127.0.0.1:4173). Choose **Agent teams** in the sidebar, or **Delegate to team** on a canvas card to start from that task. Choose a project, edit the **Lead** or any worker role, then describe the goal. Each role has a unique name, a provider and instructions. The lead sees the worker roster and chooses one to three assignments. Worker scopes are instructions. Review them for overlap and make sure each job can run independently from the recorded commit. A worktree shares your repository and user permissions.

**Plan** calls the configured lead. **Launch** starts live CLI processes in separate Git worktrees. **Review** sends the goal, assignments, paths, change lists, previous attempts and worker reports to the lead for synthesis. These actions can share project data and use quota. CLI accounts and default models come from your local installations. Check that the native executables are signed in and available on PATH. AGY support uses the `agy` CLI in sandboxed print mode, with the prompt passed as its `-p` argument. Provider-specific approval settings may limit edits or test commands.

## Work from any repository

From the AgentGraph folder, set a variable in PowerShell once per terminal session.

```powershell
$ag = (Resolve-Path .\dist\src\cli.js).Path
```

Switch to your project's Git root. No changes to its package.json or Markdown tasks are required.

```powershell
node $ag team status
node $ag team role lead claude "Own architecture. Delegate simple implementation and independent tests to Codex. Check evidence."
node $ag team role engineer codex "Keep patches small. Run the affected tests. Report assumptions."
node $ag team role frontend agy "Own UI components. Check keyboard navigation and narrow layouts."
node $ag team plan "Add pagination to the existing search API and write the client contract."
```

The final command is live. Substitute the returned ID and numeric version below. Job numbers start at one. An assignment refreshes the saved role instructions and increments the plan version. The launch command requires that exact version.

```powershell
node $ag team assign <id> 1 engineer
node $ag team status <id>
node $ag team run <id> <version>
node $ag team status <id>
node $ag team review <id>
```

## Delegate directly from an existing Claude Code session

Give your existing terminal agent the absolute path to the built CLI. Ask it to use this pattern from the target project. This avoids a second call to the planner.

```powershell
'{"goal":"Improve search","jobs":[{"role":"engineer","scope":"src/search.ts","task":"Deduplicate search results by ID, preserve order and run the existing search tests."}]}' | node $ag team propose
```

**Reusable instruction for your lead**

> Read the available roles with `node "<absolute CLI path>" team status`. Pick up to three independent, self-contained assignments using committed files. Pipe one JSON object with a goal and jobs array to `node "<absolute CLI path>" team propose`. Each job has a role, scope and task with acceptance checks. Show me the ID, version and assignments for review. After I approve, run that version with `team run <id> <version>`. Read the reports with `team status <id>`, inspect the worker files, and tell me which changes to integrate and what still needs verification. Leave commits and merges to me.

An existing Claude chat needs terminal access to use this. AgentGraph starts separate provider processes. It does not modify the Claude app or import its private conversation history.

## When a provider runs out

Before launch, change a role and reassign the pending job to pick up the change. After a worker fails, inspect its checkout while the delegation is awaiting review. Select **Continue in this checkout** and choose another worker role, or run the following live command using the latest status version.

```powershell
node $ag team resume <id> <job-number> <role> <version>
```

Only the failed job runs again. The new worker sees the assignment and partial files. Its conversation starts fresh. Resume requires an existing verified checkout on the original branch and commit. It refuses a locked checkout. Wait for all workers to finish before retrying and retry before requesting the final review. Quotas are not tracked automatically. A provider returning a normal exit with a quota message may appear as returned.

## Review and cleanup

- Local changes in the original checkout are excluded. Include required changes in a commit before planning. The lead can read the current project, including uncommitted files.
- Each worker uses a sibling folder named `wt-team-<id>-<number>`. Install project dependencies there if needed. Inspect `git -C "<path>" status --short`, `git -C "<path>" diff` and new files separately. The lead's report alone does not verify the integrated result.
- Commit and integrate accepted edits yourself, run tests on the combined result, then use Git's normal worktree cleanup for clean folders you no longer need. No automatic merge, recursive spawning or automatic retry occurs.
- Roles and delegation records live in `agentgraph/team.json` under the checkout's Git directory. Reports and errors are truncated. They can still contain private details. Keep the server local and only open trusted repositories. If the coordinator stops unexpectedly, confirm all workers have stopped and inspect remaining Git locks before recovery. The teams view refreshes every three seconds. Use Refresh to reread the checkout.
- Delegations are stored apart from the Markdown tasks. A delegation started from a canvas card records that task ID, and the card shows the delegation's status. Neither changes the other's files. The Obsidian plugin does not show delegations. The task dispatcher behind **Run** still treats Antigravity as preview-only.
