import { resolve } from "node:path";
import { assembleContext } from "./context.js";
import { pendingParents } from "./dag.js";
import { claudeRunner } from "./runners/claude.js";
import { codexRunner } from "./runners/codex.js";
import { mockRunner } from "./runners/mock.js";
import type { Runner } from "./runners/types.js";
import type { RunnerName, Task } from "./schema.js";
import { runInWorktree } from "./worktrees.js";

export type Registry = Partial<Record<RunnerName, Runner>>;
const runners: Registry = { claude: claudeRunner, codex: codexRunner };

export function blockedReason(tasks: Task[], task: Task): string | undefined {
  if (task.status !== "planned" && task.status !== "queued") {
    return `Task ${task.id} is ${task.status}. Only planned or queued tasks can start.`;
  }
  const pending = pendingParents(tasks, task);
  if (pending.length) return `Waiting for parents: ${pending.join(", ")}`;
}

/** Why a task's runner cannot start live work here, if it cannot. */
export function missingRunner(name: RunnerName, registry: Registry = runners): string | undefined {
  if (!registry[name]) return `No live runner for ${name}.`;
}

export async function dispatch(
  root: string,
  tasks: Task[],
  task: Task,
  execute = false,
  registry: Registry = runners,
): Promise<string> {
  const prompt = assembleContext(root, tasks, task);
  if (!execute) return mockRunner.run({ prompt, cwd: resolve(root, task.worktree) });

  const reason = blockedReason(tasks, task);
  if (reason) throw new Error(reason);
  const runner = registry[task.runner];
  if (!runner) throw new Error(`No live runner for ${task.runner}. Use --dry-run to preview.`);
  return runInWorktree(root, task, cwd => runner.run({ prompt, cwd }));
}
