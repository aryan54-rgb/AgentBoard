// Shared JSON contract between src/server.ts and web/. Types only, no runtime code.
import type { RunnerName, TaskStatus } from "./schema.js";

export type RunState = "running" | "succeeded" | "failed";

export interface TaskView {
  id: string;
  title: string;
  status: TaskStatus;
  runner: RunnerName;
  spec: string;
  track?: string;
  parent_ids: string[];
  progress: { completed: number; total: number };
  ready: boolean;
  blockedReason?: string;
  run?: { state: RunState; error?: string; output?: string };
}

export interface GraphResponse {
  tasks: TaskView[]; // dependency order
  error?: string; // graph failed to load; tasks is then []
}

export interface PlanRequest {
  idea: string;
  runner?: RunnerName; // overrides the planner's per-node pick
  images?: { name: string; dataBase64: string }[]; // saved to .agentgraph/assets/
}

export interface PlanResponse {
  created: string[]; // new task ids
}

export type ServerEvent =
  | { type: "graph" }
  | { type: "run-start"; id: string }
  | { type: "run-exit"; id: string; state: Exclude<RunState, "running">; error?: string };
