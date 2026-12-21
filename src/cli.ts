#!/usr/bin/env node
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { assembleContext } from "./context.js";
import { getTask, loadGraph } from "./dag.js";
import { blockedReason, dispatch } from "./dispatcher.js";
import { planTasks } from "./planner.js";
import { syncVault, installPlugin } from "./obsidian.js";
import type { RunnerName } from "./schema.js";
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
  agentgraph serve [--port N]
  agentgraph run <id> [--dry-run | --execute]
  agentgraph plan "<idea>" [--runner claude|codex|antigravity]

Runs preview the prompt by default. Only --execute launches a real CLI.`;

async function main(args: string[]) {
  const root = process.cwd();
  const [command, arg, option] = args;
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
    console.log(`AgentGraph on http://127.0.0.1:${port}`);
    return;
  }
  throw new Error(`Invalid arguments.\n${usage}`);
}

main(process.argv.slice(2)).catch((error: unknown) => {
  console.error("agentgraph:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
