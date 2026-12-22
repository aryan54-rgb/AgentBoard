export type Provider = "claude" | "codex" | "agy";
export type Effort = "low" | "medium" | "high";
/** model and effort are optional; without them each CLI uses its own default. */
export type Role = { name: string; provider: Provider; instructions: string; model?: string; effort?: Effort };
type Job = { role: Role; task: string; scope: string; id: string; path: string; effort?: Effort /* the lead's pick */;
  attempts?: { role: Role; report?: string }[];
  status: "pending" | "running" | "returned" | "failed"; report?: string; changes?: string[] };
export type Mission = { id: string; goal: string; created: string; base: string; lead: Role; jobs: Job[];
  status: "planning" | "proposed" | "running" | "review" | "reviewing" | "reviewed" | "failed";
  error?: string; review?: string; version: number; ownerPid?: number; external?: boolean;
  task?: string /* canvas task id this delegation came from */ };
export type TeamState = { roles: Role[]; missions: Mission[] };
export type Action = { type: "role"; role: Role } | { type: "plan"; goal: string; task?: string } |
  { type: "propose"; goal: string; jobs: unknown } |
  { type: "assign" | "resume"; id: string; index: number; role: string; version: number } |
  { type: "run" | "review"; id: string; version: number };
export type Snapshot = { head?: string; branch?: string; changes: string[]; total: number; commits: string[] };
