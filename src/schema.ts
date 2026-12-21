const statuses = ["planned", "queued", "in_progress", "review", "done"] as const;
const runners = ["claude", "codex", "antigravity"] as const;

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

function choice<T extends string>(field: string, value: unknown, allowed: readonly T[]): T {
  const match = allowed.find((candidate) => candidate === value);
  if (!match) throw new Error(`${field} must be one of ${allowed.join(", ")}`);
  return match;
}

export function validateFrontmatter(value: unknown): Frontmatter {
  if (typeof value !== "object" || !value || Array.isArray(value)) {
    throw new Error("Expected a YAML mapping in the frontmatter");
  }
  const { id, title, status, runner, parent_ids, branch, worktree, track } = value as Record<string, unknown>;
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

  return {
    id, title: title.trim(), parent_ids, branch, worktree,
    ...(track === undefined ? {} : { track: track.trim() }),
    status: choice("status", status, statuses),
    runner: choice("runner", runner, runners),
  };
}
