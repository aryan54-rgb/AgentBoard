#!/usr/bin/env node
import { mkdirSync, readFileSync, realpathSync } from "node:fs";
import { openTeam } from "./team.js";
import { type Action, type Effort, type Mission, type Provider } from "./teamApi.js";
import { createInterface } from "node:readline/promises";
import { checkoutSnapshot } from "./worktrees.js";
import { join } from "node:path";
import { assembleContext } from "./context.js";
import { getTask, loadGraph } from "./dag.js";
import { blockedReason, dispatch } from "./dispatcher.js";
import { planTasks } from "./planner.js";
import { syncVault, installPlugin } from "./obsidian.js";
import type { RunnerName } from "./schema.js";
import { openAppWindow } from "./desktop.js";
import { startServer } from "./server.js";
import { createWorktree, listWorktrees, removeWorktree } from "./worktrees.js";

const usage = `AgentGraph • run from the project root

  agentgraph init
  agentgraph obsidian sync
  agentgraph obsidian install-plugin
  agentgraph validate
  agentgraph list
  agentgraph context <id>
  agentgraph worktree list
  agentgraph worktree create <id>
  agentgraph worktree remove <id>
  agentgraph serve [project-path ...] [--port N] [--app]
  agentgraph do "<goal>" [--yes]   (plan, confirm, run workers, lead review)
  agentgraph team status [id]
  agentgraph team role <name> <claude|codex|agy> "<instructions>" [--model M] [--effort low|medium|high]
  agentgraph team plan "<goal>"
  agentgraph team propose  (read JSON from stdin without a provider call)
  agentgraph team assign <id> <job-number> <role>
  agentgraph team run <id> <version>
  agentgraph team resume <id> <job-number> <role> <version>
  agentgraph team review <id>
  agentgraph run <id> [--dry-run | --execute]
  agentgraph plan "<idea>" [--runner claude|codex|antigravity]

Runs preview by default. Planning, do, run --execute and team plan/run/resume/review invoke provider CLIs.`;

async function main(argv: string[]) {
  const app = argv.includes("--app");
  const args = argv.filter(a => a !== "--app");
  // `team serve` is the old name of the one combined server.
  const serveArgs = args[0] === "serve" ? args.slice(1) : args[0] === "team" && args[1] === "serve" ? args.slice(2) : undefined;
  if (app && !serveArgs) throw new Error(`--app only works with serve.\n${usage}`);
  const root = process.cwd();
  if (serveArgs) {
    const at = serveArgs.indexOf("--port");
    const port = at < 0 ? "4173" : serveArgs.splice(at, 2)[1];
    if (!/^\d+$/.test(port ?? "") || serveArgs.some(a => a.startsWith("-"))) throw new Error(`Invalid arguments.\n${usage}`);
    const projects = [...new Set((serveArgs.length ? serveArgs : [root]).map(p => realpathSync.native(p)))];
    const server = await startServer(projects[0]!, { projects, port: Number(port) });
    const url = "http://127.0.0.1:" + server.port;
    console.log("AgentGraph on " + url);
    if (app) openAppWindow(url);
    return;
  }
  const [command, arg, option] = args;
  if (command === "do") return delegate(root, args.filter(a => a !== "--yes"), args.includes("--yes"));
  if (command === "team") {
    const team = openTeam(root);
    const state = team.read();
    const m = state.missions.find(item => item.id === option);
    if (arg === "status" && args.length <= 3) {
      if (option && !m) throw Error("Unknown plan");
      console.log(JSON.stringify(m ?? { ...state, checkout: checkoutSnapshot(root) }, null, 2));
      return;
    }
    let action: Action;
    if (arg === "propose" && args.length === 2) {
      if (process.stdin.isTTY) throw Error("Pipe a JSON object with goal and jobs into team propose");
      const { goal, jobs } = JSON.parse(readFileSync(0, "utf8").replace(/^\uFEFF/, ""));
      action = { type: "propose", goal, jobs };
    } else if (arg === "role" && args.length >= 5 && args.length % 2 === 1) {
      const flags = new Map<string, string>();
      for (let i = 5; i < args.length; i += 2) flags.set(args[i]!, args[i + 1]!);
      if ([...flags.keys()].some(k => k !== "--model" && k !== "--effort")) throw Error("team role takes only --model and --effort");
      action = { type: "role", role: { name: option!, provider: args[3] as Provider, instructions: args[4]!,
        ...(flags.has("--model") ? { model: flags.get("--model") } : {}),
        ...(flags.has("--effort") ? { effort: flags.get("--effort") as Effort } : {}) } };
    }
    else if (arg === "plan" && args.length === 3) action = { type: "plan", goal: option! };
    else if (arg === "assign" && m && args.length === 5) action = { type: "assign", id: m.id, version: m.version, index: Number(args[3])-1, role: args[4]! };
    else if (arg === "resume" && m && args.length === 6) action = { type: "resume", id: m.id, version: Number(args[5]), index: Number(args[3])-1, role: args[4]! };
    else if (arg === "run" && m && args.length === 4) action = { type: "run", id: m.id, version: Number(args[3]) };
    else if (arg === "review" && m && args.length === 3) action = { type: "review", id: m.id, version: m.version };
    else throw Error("Invalid team command or plan ID. See --help.");
    const result = await team.act(action);
    console.log(JSON.stringify(result, null, 2));
    if ("jobs" in result) {
      if (result.status === "proposed") console.error("Review scopes and roles. Workers start from committed HEAD only. Launch with agentgraph team run", result.id, result.version);
      if (result.status === "review") console.error("Review reports with agentgraph team review", result.id);
      if (result.error || result.jobs.some(j => j.status === "failed")) process.exitCode = 1;
    }
    return;
  }
  if (!command || command === "--help" || command === "-h" || command === "help") {
    console.log(usage);
    return;
  }
  if (command === "obsidian" && args.length === 2) {
    if (arg === "sync") {
      const changed = syncVault(root);
      console.log(`Updated ${changed} files. Open ${join(root, ".agentgraph")} as a vault, then open Dashboard.md.`);
      return;
    }
    if (arg === "install-plugin") {
      installPlugin(root);
      console.log("Installed AgentGraph. Enable it in Obsidian's Community plugins settings.");
      return;
    }
  }
  if (args.length === 1 && command === "init") {
    mkdirSync(join(root, ".agentgraph", "tasks"), { recursive: true });
    console.log("Ready to read .agentgraph/tasks/*.md");
    return;
  }
  if (args.length === 1 && (command === "validate" || command === "list")) {
    const tasks = loadGraph(root);
    if (command === "validate") {
      console.log(`Valid DAG (${tasks.length} tasks)`);
      return;
    }
    console.log("ID\tSTATUS\tRUNNER\tPROGRESS\tREADY\tTITLE");
    for (const task of tasks) {
      const { completed, total } = task.progress;
      console.log([task.id, task.status, task.runner, `${completed}/${total}`,
        blockedReason(tasks, task) ? "no" : "yes", task.title].join("\t"));
    }
    return;
  }
  if (command === "context" && args.length === 2) {
    const tasks = loadGraph(root);
    console.log(assembleContext(root, tasks, getTask(tasks, arg)));
    return;
  }
  if (command === "worktree") {
    if (arg === "list" && args.length === 2) {
      const trees = listWorktrees(root, loadGraph(root));
      if (!trees.length) console.log("No managed worktrees.");
      for (const tree of trees) console.log([tree.id, tree.branch, tree.path].join("\t"));
      return;
    }
    if ((arg === "create" || arg === "remove") && args.length === 3) {
      const task = getTask(loadGraph(root), option);
      if (arg === "create") {
        console.log(createWorktree(root, task));
      } else {
        removeWorktree(root, task);
        console.log(`Removed ${task.worktree}. Kept branch ${task.branch}.`);
      }
      return;
    }
  }
  if (command === "run" && arg && !arg.startsWith("-") &&
      (args.length === 2 || (args.length === 3 && (option === "--dry-run" || option === "--execute")))) {
    const tasks = loadGraph(root);
    const task = getTask(tasks, arg);
    const execute = option === "--execute";
    if (!execute) {
      const reason = blockedReason(tasks, task);
      console.error(`Dry run • ${task.runner} • ${task.worktree}${reason ? " • " + reason : ""}`);
    }
    console.log(await dispatch(root, tasks, task, execute));
    return;
  }
  if (command === "plan" && arg && (args.length === 2 || (args.length === 4 && option === "--runner"))) {
    const runner = args[3];
    if (runner !== undefined && !["claude", "codex", "antigravity"].includes(runner)) {
      throw new Error("--runner must be claude, codex or antigravity");
    }
    const ids = await planTasks(root, arg, { runner: runner as RunnerName | undefined });
    console.log(`Created ${ids.length} tasks: ${ids.join(", ")}`);
    return;
  }
  throw new Error(`Invalid arguments.\n${usage}`);
}

/** `do`: the lead plans, the user confirms, workers run, then the lead reviews. Stops at the first failure. */
async function delegate(root: string, args: string[], yes: boolean) {
  const [, goal] = args;
  if (args.length !== 2 || !goal?.trim()) throw new Error(`Invalid arguments.\n${usage}`);
  const team = openTeam(root);
  const effort = (role: Mission["lead"], pick?: string) => `${role.provider}, ${role.model ?? "default model"}, effort ${pick ?? role.effort ?? "default"}`;
  console.error(`Planning with the lead (${effort(team.read().roles.find(r => r.name === "lead")!)})…`);
  const plan = await team.act({ type: "plan", goal }) as Mission;
  if (plan.status !== "proposed") throw new Error(plan.error ?? "Planning failed");
  console.log(`Plan ${plan.id}`);
  plan.jobs.forEach((j, i) => console.log(`\n${i + 1}. ${j.role.name} · ${effort(j.role, j.effort)}\n   Scope: ${j.scope}\n   ${j.task.replace(/\n/g, "\n   ")}`));
  const later = `Launch later with: agentgraph team run ${plan.id} ${plan.version}`;
  if (!yes) {
    if (!process.stdin.isTTY) throw new Error(`Not launched: add --yes to run without a prompt. ${later}`);
    const rl = createInterface({ input: process.stdin, output: process.stderr });
    const answer = await rl.question(`\nLaunch ${plan.jobs.length} worker(s) in separate Git worktrees? This uses provider quota. [y/N] `);
    rl.close();
    if (!/^y(es)?$/i.test(answer.trim())) { console.log("Not launched. " + later); return; }
  }
  console.error(`Running ${plan.jobs.length} worker(s)…`);
  const ran = await team.act({ type: "run", id: plan.id, version: plan.version }) as Mission;
  for (const j of ran.jobs) console.log(`\n## ${j.role.name}: ${j.status} · ${j.path}\n${j.report ?? ""}`);
  if (ran.jobs.some(j => j.status === "failed")) {
    process.exitCode = 1;
    console.error(`\nStopped before review. Inspect the failed worktree, then: agentgraph team resume ${ran.id} <job> <role> ${ran.version}, or agentgraph team review ${ran.id}`);
    return;
  }
  console.error("Reviewing with the lead…");
  const reviewed = await team.act({ type: "review", id: ran.id, version: ran.version }) as Mission;
  console.log(`\n## Lead review\n${reviewed.review ?? reviewed.error ?? ""}`);
  if (reviewed.status !== "reviewed") process.exitCode = 1;
  console.error("\nLogged to .agentgraph/delegations.md. Nothing was committed: check each worktree before merging.");
}

main(process.argv.slice(2)).catch((error: unknown) => {
  console.error("agentgraph:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
