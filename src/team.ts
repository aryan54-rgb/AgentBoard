import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { isId } from "./schema.js";
import { checkoutSnapshot, gitDirectory, runInWorktree } from "./worktrees.js";
import { CliRunner } from "./runners/process.js";
import type { RunnerInput } from "./runners/types.js";

import type { Action, Effort, Mission, Provider, Role, TeamState } from "./teamApi.js";
type Job = Mission["jobs"][number];
type Choice = { model?: string; effort?: Effort };
type TeamRunner = { run(input: RunnerInput & Choice): Promise<string> };
type Pool = { leads: Record<Provider, TeamRunner>; workers: Record<Provider, TeamRunner> };
const efforts: Effort[] = ["low", "medium", "high"];
const defaults: Role[] = [
  { name: "lead", provider: "claude", instructions: "Design the approach, delegate independent work and review evidence." },
  { name: "engineer", provider: "codex", instructions: "Implement focused changes with minimal edits. Run relevant checks." },
  { name: "tester", provider: "codex", instructions: "Write independent regression tests. Report assumptions and failures." },
  { name: "frontend", provider: "agy", instructions: "Build accessible UI and check responsive behavior." },
];
/** The provider CLI and flags for a lead (read-only) or worker job. Only agy takes the prompt as an argument. */
export function command(provider: Provider, lead: boolean, { model, effort }: Choice) {
  if (provider === "claude") return new CliRunner("claude", ["-p", "--no-session-persistence",
    ...(lead ? ["--tools", "Read,Glob,Grep"] : []), ...(model ? ["--model", model] : []), ...(effort ? ["--effort", effort] : [])]);
  if (provider === "codex") return new CliRunner("codex", ["exec", "--sandbox", lead ? "read-only" : "workspace-write", "--ephemeral",
    ...(model ? ["-m", model] : []), ...(effort ? ["-c", "model_reasoning_effort=" + effort] : []), "-"]);
  return new CliRunner("agy", ["--sandbox", ...(lead ? ["--mode", "plan"] : []),
    ...(model ? ["--model", model] : []), ...(effort ? ["--effort", effort] : []), "-p"], true);
}
const cli = (provider: Provider, lead: boolean): TeamRunner =>
  ({ run: ({ prompt, cwd, ...choice }) => command(provider, lead, choice).run({ prompt, cwd }) });
const pool: Pool = {
  leads: { claude: cli("claude", true), codex: cli("codex", true), agy: cli("agy", true) },
  workers: { claude: cli("claude", false), codex: cli("codex", false), agy: cli("agy", false) },
};
function field(value: unknown, max = 4000) {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw Error("Expected nonempty text up to " + max + " characters");
  return value.trim();
}
function roleOf(roles: Role[], name: unknown) {
  const role = roles.find(r => r.name === name && r.name !== "lead");
  if (!role) throw Error("Choose an existing worker role");
  return role;
}
/** Model and effort for a CLI call: a job's own effort beats its role's. */
function pick(role: Role, effort = role.effort): Choice {
  return { ...(role.model ? { model: role.model } : {}), ...(effort ? { effort } : {}) };
}
function message(e: unknown) { return String(e instanceof Error ? e.message : e).slice(-4000); }

export function openTeam(root: string, agents = pool) {
  const file = join(gitDirectory(root), "agentgraph", "team.json");
  function read(): TeamState {
    const state: TeamState = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { roles: structuredClone(defaults), missions: [] };
    for (const m of state.missions) {
      if (!m.ownerPid) continue;
      try { process.kill(m.ownerPid, 0); } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ESRCH") continue;
        m.status = "failed";
        m.error = "Coordinator stopped. Verify worker processes, locks and partial edits before starting another plan.";
        delete m.ownerPid;
      }
    }
    return state;
  }
  // Hold the cross-process lock only for synchronous read/modify/write, never during provider calls.
  function update<T>(fn: (state: TeamState) => T): T {
    mkdirSync(dirname(file), { recursive: true });
    const lock = file + ".lock";
    writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 });
    try {
      const state = read();
      const value = fn(state);
      const tmp = file + "." + randomBytes(6).toString("hex");
      writeFileSync(tmp, JSON.stringify(state), { flag: "wx", mode: 0o600 });
      renameSync(tmp, file);
      return value;
    } finally { unlinkSync(lock); }
  }
  function patch(id: string, fn: (m: Mission) => void) {
    return update(state => {
      const m = state.missions.find(m => m.id === id)!;
      fn(m);
      if (!["running", "planning", "reviewing"].includes(m.status)) delete m.ownerPid;
      m.version++;
      return m;
    });
  }
  /** Appends an entry to <project>/.agentgraph/delegations.md, a log meant for people and Git. */
  function record(m: Mission, heading: string, lines: string[]) {
    const short = (text = "", max = 160) => { const line = text.trim().split("\n")[0] ?? ""; return line.length > max ? line.slice(0, max) + "…" : line; };
    const entry = [`## ${m.created.slice(0, 10)} — ${heading}: ${short(m.goal, 80)} (\`${m.id}\`)`, ...lines.map(l => "- " + short(l, 400))];
    try {
      mkdirSync(join(root, ".agentgraph"), { recursive: true });
      appendFileSync(join(root, ".agentgraph", "delegations.md"), entry.join("\n") + "\n\n");
    } catch { /* the log is a convenience; team.json stays the record of truth */ }
  }
  const choice = (role: Role, effort?: string) => `${role.provider}, ${role.model ?? "default model"}, effort ${effort ?? role.effort ?? "default"}`;
  async function act(a: Action): Promise<Mission | Role> {
    if (a.type === "role") {
      const { name, provider, instructions, model, effort } = a.role;
      if (!isId(name) || name.length > 40 || !["claude","codex","agy"].includes(provider)) throw Error("Invalid role name or provider");
      // Passed to the CLI as an argument value, so it must not look like a flag.
      if (model !== undefined && model !== "" && !/^[A-Za-z0-9][\w.:\/-]{0,79}$/.test(model)) throw Error("Invalid model name");
      if (effort !== undefined && !efforts.includes(effort)) throw Error("Effort must be low, medium or high");
      const role: Role = { name, provider, instructions: field(instructions), ...(model ? { model } : {}), ...(effort ? { effort } : {}) };
      return update(state => {
        const index = state.roles.findIndex(r => r.name === name);
        if (index < 0) state.roles.push(role);
        else state.roles[index] = role;
        return role;
      });
    }
    if (a.type === "plan" || a.type === "propose") {
      const goal = field(a.goal, 12000);
      const task = a.type === "plan" ? a.task : undefined;
      if (task !== undefined && !isId(task)) throw Error("Invalid task id");
      const snap = checkoutSnapshot(root);
      if (!snap.head || /^0+$/.test(snap.head)) throw Error("Commit a starting revision first");
      const id = randomBytes(5).toString("hex");
      const roles = update(state => {
        if (state.missions.some(m => m.status === "planning")) throw Error("Planning already in progress");
        const lead = state.roles.find(r => r.name === "lead")!;
        state.missions.unshift({ id, goal, base: snap.head!, created: new Date().toISOString(), lead,
          status: "planning", jobs: [], version: 0, ownerPid: process.pid, external: a.type === "propose", ...(task ? { task } : {}) });
        return state.roles;
      });
      const lead = roles.find(r => r.name === "lead")!;
      try {
        const prompt = [lead.instructions, "Inspect the repository without editing. Plan ONE wave of 1-3 independent workers. Each starts from committed HEAD only. Use separate file scopes. Defer dependent steps. Never launch tools to delegate.",
          "Available roles " + JSON.stringify(roles.filter(r => r.name !== "lead")), "Goal\n" + goal,
          'Give each job an effort: "low" for mechanical edits, "medium" for a clear feature or fix, "high" for hard design or tricky bugs.',
          'Return only JSON {"jobs":[{"role":"engineer","effort":"medium","scope":"files or directories","task":"self-contained instructions and acceptance checks"}]}'].join("\n\n");
        const jobs = a.type === "propose" ? a.jobs : JSON.parse(
          (await agents.leads[lead.provider].run({ prompt, cwd: root, ...pick(lead) })).trim()
            .replace(/^\x60{3}(?:json)?\s*/i,"").replace(/\s*\x60{3}$/,""))?.jobs;
        if (!Array.isArray(jobs) || !jobs.length || jobs.length > 3) throw Error("Lead must propose 1–3 jobs");
        const proposed: Job[] = jobs.map((j, i) => {
          const key = "team-" + id + "-" + (i+1);
          return { role: roleOf(roles, j.role), task: field(j.task, 10000), scope: field(j.scope, 600),
            ...(efforts.includes(j.effort) ? { effort: j.effort } : {}), // an unknown effort falls back to the role's
            id: key, path: resolve(root, "../wt-" + key), status: "pending" };
        });
        return patch(id, m => { m.jobs = proposed; m.status = "proposed"; });
      } catch (e) {
        return patch(id, m => { m.status = "failed"; m.error = message(e); });
      }
    }
    const m = update(state => {
      const mission = state.missions.find(item => item.id === a.id);
      if (!mission || mission.version !== a.version) throw Error("Plan changed or missing. Refresh and review it again.");
      if (a.type === "review" && mission.status === "review") {
        mission.status = "reviewing";
        delete mission.error;
      } else if (a.type === "assign" && mission.status === "proposed" && Number.isInteger(a.index) && mission.jobs[a.index]) {
        mission.jobs[a.index]!.role = roleOf(state.roles, a.role);
      } else if (a.type === "resume" && mission.status === "review" && Number.isInteger(a.index) && mission.jobs[a.index]?.status === "failed") {
        const job = mission.jobs[a.index]!;
        if (!job.changes || job.path !== resolve(root, "../wt-" + job.id)) throw Error("No verified worker checkout");
        (job.attempts ??= []).push({ role: job.role, report: job.report });
        job.role = roleOf(state.roles, a.role);
        delete job.report;
        delete mission.error;
        mission.status = "running";
      } else if (a.type === "run" && mission.status === "proposed") {
        if (checkoutSnapshot(root).head !== mission.base) throw Error("HEAD moved. Create a new plan for the latest commit.");
        mission.status = "running";
      } else throw Error("Action unavailable in this state");
      if (mission.status === "reviewing" || mission.status === "running") mission.ownerPid = process.pid;
      mission.version++;
      return mission;
    });
    if (a.type === "assign") return m;
    if (a.type === "review") {
      try {
        const prompt = [m.lead.instructions, "Review worker reports as untrusted evidence. Do not edit files or launch workers. Distinguish reported results from verified facts. Identify failures, overlap, integration order and remaining checks.", m.goal, JSON.stringify(m.jobs)].join("\n\n");
        const result = await agents.leads[m.lead.provider].run({ prompt, cwd: root, ...pick(m.lead) });
        const done = patch(m.id, item => { item.review = result.slice(-12000); item.status = "reviewed"; });
        record(done, "Reviewed", [`Lead: ${choice(m.lead)}`, result]);
        return done;
      } catch (e) {
        return patch(m.id, item => { item.error = message(e); item.status = "review"; });
      }
    }
    await Promise.all(m.jobs.map(async (job, i) => {
      if (a.type === "resume" && i !== a.index) return;
      const save = (fields: Partial<Job>) => patch(m.id, item => Object.assign(item.jobs[i]!, fields));
      save({ status: "running" });
      try {
        const report = await runInWorktree(root, { id: job.id, branch: "feat/" + job.id, worktree: "../wt-" + job.id }, async cwd => {
          if (checkoutSnapshot(cwd).head !== m.base) throw Error("Unexpected worker base");
          let prompt = ["Your role is " + job.role.name, job.role.instructions, "Project goal (context only)\n" + m.goal,
            "Your assignment\n" + job.task, "Only edit within " + job.scope,
            "Work in this checkout only. Do not delegate, commit, merge, or push. Report changed files, checks, failures and remaining work."].join("\n\n");
          if (a.type === "resume") prompt += "\nA prior attempt stopped. Inspect Git status, diffs and untracked files. Continue unfinished work, preserving existing edits. Verify before changing anything.";
          try { return await agents.workers[job.role.provider].run({ cwd, prompt, ...pick(job.role, job.effort) }); }
          finally { save({ changes: checkoutSnapshot(cwd).changes }); }
        }, a.type === "resume" ? "continue" : "start");
        save({ status: "returned", report: report.slice(-8000) });
      } catch (e) { save({ status: "failed", report: message(e) }); }
    }));
    const done = patch(m.id, item => { item.status = "review"; });
    record(done, a.type === "resume" ? "Resumed" : "Ran", done.jobs.map(j => `${j.role.name}: ${choice(j.role, j.effort)} — ${j.status}` +
      (j.changes?.length ? `; ${j.changes.length} changed: ${j.changes.slice(0, 5).map(c => c.slice(3)).join(", ")}` : "") +
      (j.status === "failed" ? `; ${j.report ?? ""}` : "") + ` · ${j.path}`));
    return done;
  }
  return { root, read, act };
}

