import type { TaskView } from "../../src/api";

export const CARD_W = 280;
const GAP_X = 120;
const ROW_H = 220;

// Layered layout: column = dependency depth, row = order within the column.
// shortcut: no crossing minimisation, add barycenter ordering if graphs get wide.
export function layout(tasks: TaskView[]): Map<string, { x: number; y: number }> {
  const depth = new Map<string, number>();
  const rows = new Map<number, number>();
  const out = new Map<string, { x: number; y: number }>();
  // tasks arrive in dependency order, but stay safe if a parent shows up later
  const d = (t: TaskView, seen = new Set<string>()): number => {
    const known = depth.get(t.id);
    if (known !== undefined) return known;
    seen.add(t.id);
    let v = 0;
    for (const p of t.parent_ids) {
      const parent = tasks.find((x) => x.id === p);
      if (parent && !seen.has(p)) v = Math.max(v, d(parent, seen) + 1);
    }
    depth.set(t.id, v);
    return v;
  };
  for (const t of tasks) {
    const col = d(t);
    const row = rows.get(col) ?? 0;
    rows.set(col, row + 1);
    out.set(t.id, { x: col * (CARD_W + GAP_X), y: row * ROW_H });
  }
  return out;
}

// Selected track plus every transitive prerequisite; those outside the track are dimmed.
export function visibleFor(tasks: TaskView[], track: string | null) {
  if (!track) return new Map(tasks.map((t) => [t.id, false]));
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const out = new Map<string, boolean>(); // id -> dimmed
  const add = (id: string, dimmed: boolean) => {
    const t = byId.get(id);
    if (!t || (out.has(id) && !out.get(id))) return;
    if (out.has(id) && out.get(id) === dimmed) return;
    out.set(id, dimmed);
    t.parent_ids.forEach((p) => add(p, true));
  };
  tasks.filter((t) => t.track === track).forEach((t) => add(t.id, false));
  return out;
}
