const statuses = ["planned", "queued", "in_progress", "review", "done"] as const;
export const runners = ["claude", "codex", "antigravity"] as const;
const priorities = ["low", "medium", "high"] as const;

export type TaskStatus = (typeof statuses)[number];
export type RunnerName = (typeof runners)[number];

interface Frontmatter {
  id: string;
  title: string;
  status: TaskStatus;
  runner: RunnerName;
  parent_ids: string[];
  branch: string;
  worktree: string;
  track?: string;
  priority?: (typeof priorities)[number];
  memory?: string[];
}

export interface Task extends Frontmatter {
  spec: string;
  checklist: string;
  handoff: string;
  progress: { completed: number; total: number };
}

const idPattern = /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/;

export function isId(value: unknown): value is string {
  return typeof value === "string" && idPattern.test(value);
}

export function isMemoryName(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,251}$/.test(value)
    && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(value);
}

function choice<T extends string>(field: string, value: unknown, allowed: readonly T[]): T {
  const match = allowed.find((candidate) => candidate === value);
  if (!match) throw new Error(`${field} must be one of ${allowed.join(", ")}`);
  return match;
}

export function validateFrontmatter(value: unknown): Frontmatter {
  if (typeof value !== "object" || !value || Array.isArray(value)) {
    throw new Error("Expected a YAML mapping in the frontmatter");
  }
  const { id, title, status, runner, parent_ids, branch, worktree, track, priority, memory } = value as Record<string, unknown>;
  if (!isId(id)) throw new Error("Invalid id. Use lowercase letters and digits separated by '-' or '_'");
  if (typeof title !== "string" || !title.trim() || /[\r\n]/.test(title)) {
    throw new Error("title must be a non-empty single-line string");
  }
  if (!Array.isArray(parent_ids) || !parent_ids.every(isId)) {
    throw new Error("parent_ids must be an array of task IDs");
  }
  if (new Set(parent_ids).size !== parent_ids.length) {
    throw new Error("Duplicate task ID in parent_ids");
  }
  if (branch !== `feat/${id}`) throw new Error(`branch must be feat/${id}`);
  if (worktree !== `../wt-${id}`) throw new Error(`worktree must be ../wt-${id}`);

  if (track !== undefined && (typeof track !== "string" || !track.trim() || /[\r\n]/.test(track))) {
    throw new Error("track must be a non-empty single-line string");
  }
  if (memory !== undefined) {
    if (!Array.isArray(memory) || !memory.every(isMemoryName)) {
      throw new Error("memory must be an array of simple note names without paths or extensions");
    }
    if (new Set(memory.map(name => name.toLowerCase())).size !== memory.length) {
      throw new Error("Duplicate note in memory");
    }
  }

  return {
    id, title: title.trim(), parent_ids, branch, worktree,
    ...(track === undefined ? {} : { track: track.trim() }),
    ...(priority === undefined ? {} : { priority: choice("priority", priority, priorities) }),
    ...(memory === undefined ? {} : { memory }),
    status: choice("status", status, statuses),
    runner: choice("runner", runner, runners),
  };
}
