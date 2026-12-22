import { useEffect, useRef, useState } from "react";
import type { Action, Effort, Mission, Provider, Role, Snapshot, TeamState } from "../../src/teamApi";
import "./teams.css";

export type TeamData = TeamState & { projects: string[]; snapshot?: Snapshot; error?: string };
export type Draft = { goal: string; task?: string }; // task: the canvas node being delegated
const names = { claude: "Claude", codex: "Codex", agy: "AGY" };
// "Codex · gpt-5.1-codex · high": provider, then the model and effort when set.
const setup = (role: Role, effort = role.effort) => [names[role.provider], role.model, effort].filter(Boolean).join(" · ");
export const basename = (path: string) => path.split(/[\\/]/).pop();
function Mark({ provider }: { provider: Provider }) {
  return <span className={"mark " + provider} aria-hidden>{provider === "claude" ? "✳" : provider === "agy" ? "△" : "›_"}</span>;
}
async function request<T>(init: RequestInit): Promise<T> {
  const res = await fetch("/api/team", init);
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Cannot load workspace");
  return data;
}

export function Teams({ data, connected, path, refresh, mission, select, draft, setDraft }: {
  data?: TeamData; connected: boolean; path: string; refresh: (full?: boolean) => Promise<void>;
  mission: string; select: (id: string) => void; draft: Draft; setDraft: (d: Draft) => void;
}) {
  const [edit, setEdit] = useState<Role>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const alive = useRef(true); // false once the project changes and this view is replaced
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => setError(""), [mission]);
  async function act(action: Action) {
    if (busy) return;
    setBusy(action.type); setError("");
    try {
      const result = await request<Mission | Role>({ method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project: path, action }) });
      if (!alive.current) return;
      if (action.type === "plan" && "jobs" in result) {
        select(result.id);
        if (!result.error) setDraft({ goal: "" });
      }
      if (action.type === "role") setEdit(undefined);
    } catch (e) { if (alive.current) setError(String(e)); }
    finally {
      if (alive.current) { setBusy(""); void refresh(true); }
    }
  }
  if (!data) return <div className="teams loading">{connected ? "Opening project…" : "Connection lost. Check that the AgentGraph server is still running."}</div>;
  const m = data.missions.find(x => x.id === mission);
  const lead = data.roles.find(r => r.name === "lead");
  const snap = data.snapshot;
  const disabled = !!busy || !connected;
  const tooLong = draft.goal.length > 12000; // the server's limit; a delegated spec can exceed it
  return <div className="teams">
      <div className="crumb"><span title={path}>{basename(path)}</span><span>{snap?.branch ?? "Checkout"} · {snap?.head?.slice(0,7)}</span>
        <button onClick={()=>void refresh(true)}>Refresh</button></div>
      {!connected && <p role="alert">Connection lost. Reconnecting…</p>}
      {(error || data.error) && <p role="alert">{error || data.error}</p>}
      {!lead ? null : !m ? <>
        <h1 tabIndex={-1}>Delegate work</h1>
        <p>Give {names[lead.provider]} a goal. Review the proposed assignments before any worker starts.</p>
        <div className="composer">
          {draft.task && <small>From canvas task <code>{draft.task}</code> <button onClick={()=>setDraft({goal:draft.goal})}>Unlink</button></small>}
          <textarea aria-label="Project goal" aria-invalid={tooLong} aria-describedby={tooLong ? "goal-length" : undefined} placeholder="What should the team build or investigate?" value={draft.goal} onChange={e=>setDraft({...draft,goal:e.target.value})} disabled={busy==="plan"}/>
          <div className="line"><span><Mark provider={lead.provider}/>{names[lead.provider]} · Lead</span>
          {tooLong && <span id="goal-length" role="alert">{draft.goal.length.toLocaleString()} of 12,000 characters. Shorten the goal to plan.</span>}
          <button className="go" disabled={disabled || tooLong || !draft.goal.trim()} onClick={()=>void act({type:"plan",goal:draft.goal,...(draft.task?{task:draft.task}:{})})}>{busy==="plan"?"Planning…":"Plan with "+names[lead.provider]}</button></div>
        </div>
        <small>Planning uses provider quota and may share project context. Workers start from committed files only.</small>
        {snap && <details><summary>{snap.total ? snap.total+" local changes excluded from worker checkouts" : "Clean checkout"} · Recent commits</summary>
          <pre>{[...snap.commits,...snap.changes].join("\n")}</pre></details>}
        <h2>Team roles</h2>
        <p>Choose a role to change its provider or instructions. The lead can assign up to three parallel jobs.</p>
        {data.roles.map(r=><button key={r.name} className="role" onClick={()=>setEdit(r)}><Mark provider={r.provider}/>
          <span><strong>{r.name}</strong><small>{r.instructions}</small></span><span>{setup(r)}　›</span></button>)}
        <button className="add" onClick={()=>setEdit({name:"",provider:"codex",instructions:""})}>＋ Add role</button>
      </> : <>
        <h1 tabIndex={-1}>{m.goal}</h1>
        <p>{m.status} · {m.id} · Base {m.base.slice(0,8)}{m.task && " · Canvas task " + m.task}{m.external && " · Submitted from terminal"}</p>
        <details><summary><Mark provider={m.lead.provider}/>{names[m.lead.provider]} · Lead</summary><p>{m.lead.instructions}</p></details>
        {m.error && <p role="alert">{m.error}</p>}
        {m.jobs.map((job,i)=><section key={job.id}>
          <div className="line"><strong><Mark provider={job.role.provider}/>{job.role.name} · {setup(job.role, job.effort)}</strong>
          {m.status === "proposed" ? <select aria-label={"Reassign job "+(i+1)} value="" disabled={disabled} onChange={e=>void act({type:"assign",id:m.id,index:i,version:m.version,role:e.target.value})}>
            <option value="" disabled>Reassign</option>{data.roles.filter(r=>r.name!=="lead").map(r=><option key={r.name} value={r.name}>{r.name} · {names[r.provider]}</option>)}</select> : <b>{job.status}</b>}</div>
          <p>{job.role.instructions}</p><div className="task">{job.task}</div>
          <p><strong>Scope</strong>　{job.scope}</p><code>{job.path}</code>
          {!!job.changes?.length && <pre>{job.changes.join("\n")}</pre>}
          {job.report && <pre>{job.report}</pre>}
          {job.attempts?.map((attempt,n)=><details key={n}><summary>Earlier attempt · {names[attempt.role.provider]}</summary><pre>{attempt.report}</pre></details>)}
          {m.status==="review" && job.status==="failed" && job.changes && <details>
            <summary>Continue in this checkout</summary>
            <p>Inspect partial edits first. Selecting a role below launches one live worker with access to these files and uses provider quota.</p>
            {data.roles.filter(r=>r.name!=="lead").map(r=><button key={r.name} disabled={disabled} title={r.instructions}
              onClick={()=>void act({type:"resume",id:m.id,index:i,role:r.name,version:m.version})}>Resume as {r.name} · {names[r.provider]}</button>)}
          </details>}
        </section>)}
        {m.status==="proposed" && <><p>Check that scopes are independent. Launching uses provider quota and creates separate Git worktrees at {m.base.slice(0,8)}. Local edits are excluded.</p>
          <button className="go" disabled={disabled} onClick={()=>void act({type:"run",id:m.id,version:m.version})}>Launch {m.jobs.length} {m.jobs.length===1?"worker":"workers"}</button></>}
        {m.status==="review" && <><p>Send assignments, paths, change lists and reports to {names[m.lead.provider]} for review. This uses provider quota.</p>
          <button className="go" disabled={disabled} onClick={()=>void act({type:"review",id:m.id,version:m.version})}>Review with {names[m.lead.provider]}</button></>}
        {m.review && <><h2>Lead review</h2><pre>{m.review}</pre></>}
      </>}
      {edit && <RoleEditor initial={edit} close={()=>setEdit(undefined)} busy={disabled} error={error} save={role=>void act({type:"role",role})} roles={data.roles}/>}
  </div>;
}

function RoleEditor({initial,close,busy,error,save,roles}:{initial:Role;close:()=>void;busy:boolean;error:string;save:(r:Role)=>void;roles:Role[]}) {
  const [r,set] = useState(initial);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal();},[]);
  return <dialog ref={dialog} onCancel={close} aria-label="Role settings"><form onSubmit={e=>{e.preventDefault();save(r);}}>
    <h2>{initial.name?"Edit role":"Add role"}</h2>
    <label>Name<input required maxLength={40} pattern="[a-z0-9]+([_\-][a-z0-9]+)*" title="Lowercase letters and digits separated by single hyphens or underscores" disabled={!!initial.name} value={r.name} onChange={e=>set({...r,name:e.target.value})}/></label>
    <label>Provider<select value={r.provider} onChange={e=>set({...r,provider:e.target.value as Provider})}>{Object.entries(names).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
    <label>Model<input maxLength={80} placeholder="CLI default" pattern="[A-Za-z0-9][\w.:\/\-]*" title="Letters, digits and . : / _ -" value={r.model ?? ""}
      onChange={e=>{const {model:_,...rest}=r; set(e.target.value ? {...rest,model:e.target.value} : rest);}}/></label>
    <label>Effort<select value={r.effort ?? ""} onChange={e=>{const {effort:_,...rest}=r; set(e.target.value ? {...rest,effort:e.target.value as Effort} : rest);}}>
      <option value="">CLI default</option>{["low","medium","high"].map(x=><option key={x} value={x}>{x}</option>)}</select></label>
    <label>Instructions<textarea required maxLength={4000} value={r.instructions} onChange={e=>set({...r,instructions:e.target.value})}/></label>
    <p>Saved for future plans. Reassign a pending job to apply an updated worker role.</p>
    {error && <p role="alert">{error}</p>}
    {!initial.name && roles.some(x=>x.name===r.name) && <p role="alert">That name is already taken.</p>}
    <div className="line"><button type="button" onClick={close}>Cancel</button><button className="go" disabled={busy || !r.instructions.trim() || (!initial.name && roles.some(x=>x.name===r.name))}>Save role</button></div>
  </form></dialog>;
}

