#!/usr/bin/env node
import { mkdirSync, readFileSync, realpathSync } from "node:fs";
import { openTeam } from "./team.js";
import { type Action, type Provider } from "./teamApi.js";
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
  agentgraph serve [--port N] [--app]
  agentgraph team serve [project-path ...] [--port N] [--app]
  agentgraph team status [id]
  agentgraph team role <name> <claude|codex|agy> "<instructions>"
  agentgraph team plan "<goal>"
  agentgraph team propose  (read JSON from stdin without a provider call)
  agentgraph team assign <id> <job-number> <role>
  agentgraph team run <id> <version>
  agentgraph team resume <id> <job-number> <role> <version>
  agentgraph team review <id>
  agentgraph run <id> [--dry-run | --execute]
  agentgraph plan "<idea>" [--runner claude|codex|antigravity]

Runs preview by default. Planning, run --execute and team plan/run/resume/review invoke provider CLIs.`;

async function main(argv: string[]) {
  const app = argv.includes("--app");
  const args = argv.filter(a => a !== "--app");
  if (app && !(args[0] === "serve" || (args[0] === "team" && args[1] === "serve"))) {
    throw new Error(`--app only works with serve and team serve.\n${usage}`);
  }
  const root = process.cwd();
  const [command, arg, option] = args;
  if (command === "team") {
    if (arg === "serve") {
      const paths = args.slice(2);
      const port = paths.at(-2) === "--port" ? Number(paths.splice(-2)[1]) : 4174;
      const projects = [...new Set((paths.length ? paths : [root]).map(p => realpathSync.native(p)))];
      const server = await startServer(root, { projects, port });
      const url = "http://127.0.0.1:" + server.port + "/team";
      console.log("AgentGraph Teams on " + url);
      if (app) openAppWindow(url);
      return;
    }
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
    } else if (arg === "role" && args.length === 5) action = { type: "role", role: { name: option!, provider: args[3] as Provider, instructions: args[4]! } };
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
  if (command === "serve" && (args.length === 1 || (args.length === 3 && arg === "--port" && /^\d+$/.test(option!)))) {
    const { port } = await startServer(root, args.length === 3 ? { port: Number(option) } : {});
    const url = "http://127.0.0.1:" + port;
    console.log("AgentGraph on " + url);
    if (app) openAppWindow(url);
    return;
  }
  throw new Error(`Invalid arguments.\n${usage}`);
}

main(process.argv.slice(2)).catch((error: unknown) => {
  console.error("agentgraph:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
