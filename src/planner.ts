import type { Runner } from "./runners/types.js";
import type { RunnerName } from "./schema.js";

export async function planTasks(
  _root: string,
  _idea: string,
  _opts?: { runner?: RunnerName; run?: Runner; extraSpec?: string },
): Promise<string[]> {
  throw new Error("planner not implemented");
}
