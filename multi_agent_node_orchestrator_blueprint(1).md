# Visual Multi-Agent Orchestrator: Architectural Blueprint
**Orchestrating Claude Max, Codex Plus, and Antigravity AI Pro (AGY) via a Node-Based Task Graph**

---

## 1. Executive Summary & Problem Statement

Modern AI-assisted development breaks down when a project grows beyond a single feature. Relying on linear chat interfaces creates three compounding bottlenecks:

1. **Token Burn & Context Rot:** Keeping a single marathon thread open forces the model to re-process massive conversation histories and stale tool outputs on every turn. Using a high-reasoning model like Claude for every boilerplate edit rapidly exhausts usage limits.
2. **Context-Switching Friction:** Jumping between Claude, Codex, and Antigravity mid-task feels jarring because **context is trapped inside each tool's chat window**. Switching tools means manually re-explaining architecture, constraints, and recent changes.
3. **Serial Bottlenecks:** Standard chat forces a single-threaded workflow. You cannot safely run multiple coding agents on the same repository simultaneously without them overwriting each other's files.

### The Solution
Move all project state **out of chat threads and into a visual Directed Acyclic Graph (DAG) of task nodes**. Each node represents an isolated, version-controlled unit of work backed by a standardized Markdown specification and an isolated Git Worktree. Instead of "switching apps," you stay on one visual board and route each node to the model best suited for that specific job.

---

## 2. Multi-Model Orchestration Strategy

Rather than treating your three subscriptions as interchangeable fallbacks, assign each model a dedicated architectural role based on its strengths and cost profile.

| Model / Tier | Assigned Role | Primary Responsibilities | Why It Fits Here |
| :--- | :--- | :--- | :--- |
| **Claude Max** | **Architect, Planner & Reviewer** | • Breaking high-level prompts into DAG nodes<br>• Writing tight technical specs & acceptance criteria<br>• Debugging gnarly cross-system issues<br>• Reviewing final diffs before merge | Planning and code review consume a fraction of the tokens used in iterative edit-test loops. You get Claude's taste and reasoning guiding the entire repo without burning quota on routine typing. |
| **Codex Plus** | **Parallel Implementation Worker** | • Executing well-scoped leaf nodes (`0/4` checklists)<br>• CRUD endpoints, refactors, migrations<br>• Writing & fixing unit/integration tests<br>• Repetitive bug fixes | Once Claude locks down the spec and file scope, Codex does not need to guess architecture. You can dispatch multiple headless Codex workers in parallel to burn through heavy implementation work. |
| **Antigravity AI Pro (AGY)** | **Explorer, UI Specialist & Overflow** | • Codebase-wide research & dependency mapping<br>• UI/frontend nodes with pasted screenshots/mockups<br>• Large-context synthesis across many files<br>• Parallel execution overflow | Ideal for ingesting broad context before planning begins, handling visual/UI tasks via pasted images, and keeping velocity high across parallel branches without touching Claude's allowance. |

### The Routing Matrix (Decision Rules)
When a new node is created, the planner assigns a default `runner` based on task type (which you can override via the node's `Adv` dropdown):
* **New architecture / ambiguous requirements / final QA** $\rightarrow$ `claude`
* **Well-defined backend logic / tests / refactors** $\rightarrow$ `codex`
* **Repo discovery / UI polish / visual bugs / parallel overflow** $\rightarrow$ `agy`

---

## 3. System Architecture

The system is designed as a lightweight, local-first developer tool—no heavy cloud infrastructure required.

```text
+-------------------------------------------------------------------+
|                     1. VISUAL CANVAS (UI LAYER)                   |
|   React + React Flow (@xyflow/react)                              |
|   - Infinite DAG Canvas, Dependency Arrows, Top Track Filters     |
|   - "New Task" Prompt Modal (Text + Ctrl+V Image Attachments)     |
|   - Live Node Cards (Runner Badge, 0/4 Progress, Status Pulse)    |
+---------------------------------+---------------------------------+
                                  | REST / WebSockets / SSE
+---------------------------------v---------------------------------+
|                   2. ORCHESTRATOR BACKEND (LOCAL)                 |
|   Node.js / FastAPI / Go                                          |
|   - Graph State Manager (reads/writes .agent-board/)              |
|   - Planner Service (Prompt -> Structured JSON -> Nodes/Edges)    |
|   - Dispatcher & Process Pool (Spawns CLI / API runners)          |
+---------------------------------+---------------------------------+
                                  |
         +------------------------+------------------------+
         |                                                 |
+--------v-----------------------+       +-----------------v--------+
|   3. FILE-BACKED STATE LAYER   |       |  4. EXECUTION ISOLATION  |
|   .agent-board/                |       |  Git Worktrees           |
|   ├── graph.json               |       |  ../wt-task-01/ (codex)  |
|   ├── assets/ (screenshots)    |       |  ../wt-task-02/ (agy)    |
|   └── tasks/                   |       |  ../wt-task-03/ (claude) |
|       ├── 01-auth-spec.md      |       +--------------------------+
|       └── 02-jwt-tests.md      |
+--------------------------------+
```

### Core Components
1. **Visual Canvas (Frontend):** Built with React Flow. Displays feature tracks as top filter pills (e.g., *Auth*, *UI Polish*, *Core Engine*) so large projects stay uncluttered.
2. **File-Backed State (`.agent-board/`):** Storing nodes as plain Markdown files and edges in `graph.json` means your entire AI workflow is Git-trackable, human-editable, and directly readable by any CLI agent.
3. **Git Worktree Manager:** Automatically creates an isolated working directory (`git worktree add ../wt-<node-id> -b feat/<node-id>`) whenever a node starts running, preventing parallel agents from colliding on disk.

---

## 4. The Shared Brain: Node Schema & Handoff Protocol

To make switching between Claude, Codex, and AGY completely invisible, **no agent ever reads another agent's chat history**. Instead, all communication happens through a strict Markdown node contract.

### Standardized Node File (`tasks/04-auth-middleware.md`)
```markdown
---
id: task-04
title: Implement JWT Auth Middleware
short_title: JWT Middleware
track: Backend Core
runner: codex          # claude | codex | agy
status: in_progress    # planned | queued | in_progress | review | done
parent_ids: [task-01]
branch: feat/task-04
---

## Objective
Add JWT verification middleware for all `/api/v1/*` routes using the token utility created in `task-01`.

## Files in Scope
- `src/middleware/auth.ts` (create)
- `src/routes/index.ts` (modify)
- `tests/auth.middleware.test.ts` (create)

## Subtasks (Drives the 0/4 UI Counter)
- [x] Create JWT extraction and verification helper
- [x] Attach decoded user payload to request context
- [ ] Return standardized 401/403 error responses
- [ ] Add unit tests covering expired, malformed, and valid tokens

## Attached Assets
- `../assets/auth-flow-diagram.png`

## Handoff Summary (Written by Agent on Completion)
> *Populated automatically when the node finishes. Child nodes read ONLY this section + the git diff.*
- Added `verifyJwt` middleware in `src/middleware/auth.ts`.
- Exported `AuthenticatedRequest` type for downstream route handlers.
- All 6 unit tests passing via `npm test`.
```

### How Context Injection Works
When a child node (`task-05`) is dispatched to a worker, the orchestrator builds a **minimal, high-signal prompt** containing only:
1. The project's root rules (`AGENTS.md` / `CLAUDE.md`).
2. `task-05.md` (its own spec and checklist).
3. The **Handoff Summary** (and optionally `git diff --stat`) of its direct `parent_ids`.

This keeps every agent's context window lean, fast, and razor-focused.

---

## 5. End-to-End Task Lifecycle

1. **Capture:** You open the **New Task** modal, type a rough idea (e.g., *"Add persistent character slots with save/load UI"*), and optionally paste a UI mockup with `Ctrl+V`.
2. **Plan (Claude / AGY):**
   * If the area of the codebase is unfamiliar, **AGY** runs a quick read-only discovery pass to map relevant files.
   * **Claude** generates a structured JSON plan: a parent spec node + 2–4 child implementation nodes, auto-assigning `runner` tags (`codex` for backend/tests, `agy` for UI) and wiring dependency arrows.
3. **Isolate:** When a node's dependencies are `done`, the orchestrator spins up a dedicated Git Worktree for that node.
4. **Execute:** The assigned runner (`codex exec`, `claude -p`, or AGY) executes inside the worktree, checking off `- [x]` items in the node's Markdown file as it progresses. The UI live-updates `0/4` $\rightarrow$ `4/4`.
5. **Verify:** Automated checks (linter, typecheck, unit tests) run inside the worktree. If they fail, the worker gets up to $N$ self-heal retries before flagging the node for human/Claude intervention.
6. **Review & Merge (Claude + Human):** Once `4/4` is reached, the node enters `review`. **Claude** runs a low-token diff review against the original spec, flagging any architectural drift. You approve, merge the branch to `main`, and the worktree is pruned.

---

## 6. How This Improves Your Workflow (All Scopes)

### 1. Token & Quota Efficiency
* **Eliminates Re-Processing Tax:** Fresh, scoped sessions per node mean you stop paying to re-send 100k+ tokens of old chat logs on every turn.
* **Maximizes Subscription ROI:** Claude Max stays reserved for high-leverage thinking (planning, architecture, review), while Codex Plus and AGY absorb the heavy token volume of code generation, test loops, and broad exploration.

### 2. Zero Context-Switching Friction
* **One Mental Model:** You interact with a single visual board. Whether a card is powered by Claude, Codex, or AGY is just a badge on the card.
* **Seamless Handoffs:** Because the Markdown file + Handoff Summary is the source of truth, Codex can seamlessly pick up a spec written by Claude, and Claude can seamlessly review code written by AGY.

### 3. True Parallelism & Velocity
* **Multi-Track Execution:** Independent branches on the graph (e.g., *UI Component* on AGY + *API Endpoint* on Codex) run simultaneously in separate Git Worktrees without merge collisions.
* **Instant Project Visibility:** You never have to scroll through terminal tabs to remember what is done. The canvas shows exact completion state (`4/4` vs `1/4`) at a glance.

### 4. Higher Code Quality & Lower Hallucination Rate
* **Tighter Scope:** Agents make far fewer mistakes when given a 3-file scope and a 4-item checklist than when asked to "build the whole feature" in one shot.
* **Built-in Separation of Concerns:** Having one model write the code (Codex/AGY) and another model review the diff (Claude) catches blind spots that a single model reviewing its own work often misses.

---

## 7. Guardrails, Edge Cases & Failure Recovery

* **Runaway Retry Loops:** Cap automated test-fix retries at 3 attempts per node. If a Codex node fails 3 times, pause execution and offer a 1-click **"Escalate to Claude"** button that hands the failing diff + error log to Claude.
* **Merge Conflicts Between Parallel Nodes:** Before merging a completed worktree into `main`, run an automated `git rebase main` inside the worktree. If conflicts occur, dispatch a lightweight conflict-resolution pass before final review.
* **Human-in-the-Loop Gates:** Never auto-merge to `main` by default. Keep two deliberate human checkpoints:
  1. **After Planning:** Quick 10-second glance at the generated nodes before hitting "Run".
  2. **Before Merging:** Reviewing Claude's diff summary and clicking "Merge".
* **Stale Specs:** If you manually edit code outside the orchestrator, a quick "Sync Context" action updates the parent node's Handoff Summary from `git diff` so downstream nodes stay accurate.

---

## 8. Phased Implementation Roadmap

### Phase 1: Zero-Code Validation (Weekend / 1–2 Hours)
* **Goal:** Prove the multi-model handoff loop before writing any UI code.
* **Setup:** Create `.agent-board/tasks/` in an active repo and optionally view it in **Obsidian Canvas**.
* **Workflow:** Manually prompt Claude to generate 3–4 Markdown task files, run Codex CLI on the leaf nodes inside manual Git Worktrees, and have Claude review the final diff.

### Phase 2: Automated CLI Dispatcher & Worktree Runner (Week 1)
* **Goal:** Eliminate manual worktree setup and copy-pasting prompts.
* **Build:** A lightweight Node.js or Python CLI (`orch run task-04`) that:
  1. Parses the YAML frontmatter (`runner`, `parent_ids`).
  2. Creates the Git Worktree automatically.
  3. Assembles the scoped prompt (Spec + Parent Handoff).
  4. Invokes the appropriate CLI/agent and writes the Handoff Summary on completion.

### Phase 3: The Visual React Flow Dashboard (Weeks 2–3)
* **Goal:** Replicate the exact visual experience from the livestream.
* **Build:**
  * Local web UI using **React + `@xyflow/react`** with dark-mode task cards, `0/4` progress counters, and top track filters.
  * The **New Task** modal with `Ctrl+V` image paste support and an `Adv` dropdown for model routing.
  * Real-time log streaming (SSE/WebSockets) so you can click any running node to watch Claude, Codex, or AGY work live.