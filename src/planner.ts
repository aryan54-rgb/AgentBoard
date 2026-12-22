import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { stringify } from "yaml";
import { loadGraph, topologicalOrder } from "./dag.js";
import { parseTask } from "./parser.js";
import { claudeRunner } from "./runners/claude.js";
import type { Runner } from "./runners/types.js";
import { isId, type RunnerName, type Task } from "./schema.js";

const maxTasks = 5;

function buildPrompt(idea: string, existing: Task[]): string {
  const known = existing.map((t) => `- ${t.id}: ${t.title}`).join("\n") || "(none)";
  return `You are the planner for a multi-agent task graph. Split the idea below into 2-${maxTasks} task nodes.

Idea:
${idea}

Existing tasks (do not reuse these ids; new tasks may list them in parent_ids):
${known}

Routing rules for "runner":
- claude: new architecture, ambiguous work, final QA
- codex: well-defined backend logic, tests, refactors
- antigravity: repo discovery, UI polish, visual work

Rules:
- ids: lowercase letters/digits separated by - or _; parent_ids must reference existing or new ids; no cycles.
- spec: self-contained (agents never see this chat), with file scope and acceptance criteria. Inside a spec use only ### or deeper headings.
- checklist: 2-5 concrete items.
- track: a short lane name such as "backend" or "ui".

Reply with only one fenced \`\`\`json block of exactly this shape:
{"tasks":[{"id":"","title":"","track":"","runner":"claude","parent_ids":[],"spec":"","checklist":[""]}]}`;
}

function extractJson(output: string): unknown {
  const fenced = /```(?:json)?\s*\n([\s\S]*?)\n```/i.exec(output);
  try {
    return JSON.parse((fenced ? fenced[1]! : output).trim());
  } catch (error) {
    throw new Error(`Planner output is not valid JSON: ${(error as Error).message}`, { cause: error });
  }
}

function toMarkdown(raw: unknown, index: number, override: RunnerName | undefined, extra: string | undefined,
  linkTargets?: Map<string, string>): { source: string; task: Task } {
  const n = raw as Record<string, unknown>;
  if (typeof raw !== "object" || !raw) throw new Error(`Planned task ${index + 1} is not an object`);
  const { id, title, track, parent_ids, spec, checklist } = n;
  if (typeof id !== "string") throw new Error(`Planned task ${index + 1} has no id`);
  if (typeof spec !== "string" || !spec.trim()) throw new Error(`Planned task ${id} needs a spec`);
  if (!Array.isArray(checklist) || !checklist.every((c) => typeof c === "string" && c.trim() && !/[\r\n]/.test(c))) {
    throw new Error(`Planned task ${id} needs a checklist of single-line strings`);
  }
  if (track !== undefined && typeof track !== "string") throw new Error(`Planned task ${id} track must be a string`);
  // Invalid values (e.g. bad runner) are rejected by parseTask below.
  const front = stringify({
    id, title, status: "planned", runner: override ?? n.runner,
    parent_ids: linkTargets && Array.isArray(parent_ids) ? parent_ids.map(parent =>
      isId(parent) && (!linkTargets.has(parent) || linkTargets.get(parent) === parent + ".md")
        ? `[[tasks/${parent}]]` : parent) : parent_ids,
    ...(track ? { track } : {}), branch: `feat/${id}`, worktree: `../wt-${id}`,
  }, { lineWidth: 0 });
  const body = index === 0 && extra ? `${spec.trim()}\n\n${extra.trim()}` : spec.trim();
  const source = `---\n${front}---\n\n## Spec\n\n${body}\n\n## Checklist\n\n${checklist.map((c) => `- [ ] ${c.trim()}`).join("\n")}\n\n## Handoff Summary\n`;
  // A # or ## heading (or a --- underline) in the spec would end the section and silently drop instructions.
  const parsed = parseTask(source);
  if (parsed.spec !== body.replace(/\r\n?/g, "\n") || parsed.progress.total !== checklist.length) {
    throw new Error(`Planned task ${id} would lose instructions when saved. Use ### or deeper headings inside its spec and plain checklist items.`);
  }
  return { source, task: parsed };
}

export async function planTasks(
  root: string,
  idea: string,
  opts: { runner?: RunnerName; run?: Runner; extraSpec?: string } = {},
): Promise<string[]> {
  if (!idea.trim()) throw new Error("Idea must not be empty");
  const output = await (opts.run ?? claudeRunner).run({ prompt: buildPrompt(idea, loadGraph(root)), cwd: root });
  const json = extractJson(output);
  const list = (json as { tasks?: unknown } | null)?.tasks;
  if (!Array.isArray(list) || !list.length) throw new Error('Planner output must be {"tasks":[...]} with at least one task');
  if (list.length > maxTasks) throw new Error(`Planner returned ${list.length} tasks; the limit is ${maxTasks}`);

  // Reread after the provider call: task files may have changed while it ran.
  const targets = existsSync(join(root, ".agentgraph", ".views.json")) ? new Map<string, string>() : undefined;
  const nodes = new Map(loadGraph(root, targets).map((t) => [t.id, t]));
  const files: [string, string][] = [];
  list.forEach((raw, i) => {
    const { source, task } = toMarkdown(raw, i, opts.runner, opts.extraSpec, targets);
    if (nodes.has(task.id)) throw new Error(`Duplicate task ID ${task.id}`);
    nodes.set(task.id, task);
    files.push([task.id, source]);
  });
  topologicalOrder(nodes); // throws on missing parents and cycles

  const written: string[] = [];
  try {
    for (const [id, source] of files) {
      const path = join(root, ".agentgraph", "tasks", `${id}.md`);
      writeFileSync(path, source, { flag: "wx" });
      written.push(path);
    }
  } catch (error) {
    for (const path of written) rmSync(path, { force: true }); // all-or-nothing
    throw error;
  }
  return files.map(([id]) => id);
}
