import { useEffect, useRef, useState } from "react";
import type { Action, Mission, Provider, Role, TeamState } from "../../src/teamApi";
import type { Snapshot } from "../../src/teamApi";
import "./teams.css";

type Data = TeamState & { projects: string[]; snapshot?: Snapshot };
const names = { claude: "Claude", codex: "Codex", agy: "AGY" };
const basename = (path: string) => path.split(/[\\/]/).pop();
function Mark({ provider }: { provider: Provider }) {
  return <span className={"mark " + provider} aria-hidden>{provider === "claude" ? "✳" : provider === "agy" ? "△" : "›_"}</span>;
}
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch("/api/team" + url, init);
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Cannot load workspace");
  return data;
}

export function Teams() {
  const [project, setProject] = useState(0);
  const [data, setData] = useState<Data>();
  const [selected, select] = useState("");
  const [edit, setEdit] = useState<Role>();
  const [goal, setGoal] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [connected, setConnected] = useState(true);
  const epoch = useRef(0);
  const latest = useRef(0);
  async function refresh(full = false) {
    const seq = ++latest.current;
    try {
      const result = await request<Data>("?project=" + project + (full ? "&snapshot" : ""));
      if (seq !== latest.current) return;
      setConnected(true);
      setData(prev => ({ ...result, snapshot: result.snapshot ?? prev?.snapshot }));
    } catch { if (seq === latest.current) setConnected(false); }
  }
  useEffect(() => {
    void refresh(true);
    const timer = setInterval(() => void refresh(), 3000);
    return () => { clearInterval(timer); latest.current++; };
  }, [project]);
  function switchTo(i: number) {
    if (project === i) return;
    epoch.current++; latest.current++;
    setData(undefined); setGoal(""); setBusy(""); setEdit(undefined); select(""); setError(""); setProject(i);
  }
  const path = data?.projects[project] ?? "";
  async function act(action: Action) {
    if (busy) return;
    const current = epoch.current;
    setBusy(action.type); setError("");
    try {
      const result = await request<Mission | Role>("", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project: path, action }) });
      if (current !== epoch.current) return;
      if (action.type === "plan" && "jobs" in result) {
        select(result.id);
        if (!result.error) setGoal("");
      }
      if (action.type === "role") setEdit(undefined);
    } catch (e) { if (current === epoch.current) setError(String(e)); }
    finally {
      if (current === epoch.current) { setBusy(""); void refresh(true); }
    }
  }
  if (!data) return <div className="teams loading">{connected ? "Opening projects…" : "Connection lost. Open the URL from team serve."}</div>;
  const m = data.missions.find(x => x.id === selected);
  const lead = data.roles.find(r => r.name === "lead")!;
  const snap = data.snapshot;
  const disabled = !!busy || !connected;
  return <div className="teams">
    <aside>
      <div className="brand"><svg width="30" height="30" viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M6 23 15 6l9 17H6l9-7"/>{[[6,23],[15,6],[24,23],[15,16]].map(([x,y]) => <circle key={x+"-"+y} cx={x} cy={y} r={3} fill="currentColor"/>)}</svg>AgentGraph</div>
      <h3>Projects</h3>
      {data.projects.map((p,i) => <button key={p} className={i===project?"chosen":""} title={p} onClick={()=>switchTo(i)}>{basename(p)}</button>)}
      <h3>Delegations</h3>
      <button className={!selected?"chosen":""} onClick={()=>{select(""); setError("");}}>＋ New delegation</button>
      {data.missions.map(x => <button key={x.id} className={x.id===selected?"chosen":""} onClick={()=>{select(x.id);setError("");}}>
        {x.goal.slice(0,65)}<small>{x.status} · {new Date(x.created).toLocaleDateString()}</small></button>)}
    </aside>
    <main>
      <div className="crumb"><span title={path}>{basename(path)}</span><span>{snap?.branch ?? "Checkout"} · {snap?.head?.slice(0,7)}</span>
        <button onClick={()=>void refresh(true)}>Refresh</button></div>
      {!connected && <p role="alert">Connection lost. Reconnecting…</p>}
      {error && <p role="alert">{error}</p>}
      {!m ? <>
        <h1>Delegate work</h1>
        <p>Give {names[lead.provider]} a goal. Review the proposed assignments before any worker starts.</p>
        <div className="composer">
          <textarea aria-label="Project goal" placeholder="What should the team build or investigate?" maxLength={12000} value={goal} onChange={e=>setGoal(e.target.value)} disabled={busy==="plan"}/>
          <div className="line"><span><Mark provider={lead.provider}/>{names[lead.provider]} · Lead</span>
          <button className="go" disabled={disabled || !goal.trim()} onClick={()=>void act({type:"plan",goal})}>{busy==="plan"?"Planning…":"Plan with "+names[lead.provider]}</button></div>
        </div>
        <small>Planning uses provider quota and may share project context. Workers start from committed files only.</small>
        {snap && <details><summary>{snap.total ? snap.total+" local changes excluded from worker checkouts" : "Clean checkout"} · Recent commits</summary>
          <pre>{[...snap.commits,...snap.changes].join("\n")}</pre></details>}
        <h2>Team roles</h2>
        <p>Choose a role to change its provider or instructions. The lead can assign up to three parallel jobs.</p>
        {data.roles.map(r=><button key={r.name} className="role" onClick={()=>setEdit(r)}><Mark provider={r.provider}/>
          <span><strong>{r.name}</strong><small>{r.instructions}</small></span><span>{names[r.provider]}　›</span></button>)}
        <button className="add" onClick={()=>setEdit({name:"",provider:"codex",instructions:""})}>＋ Add role</button>
      </> : <>
        <h1>{m.goal}</h1>
        <p>{m.status} · {m.id} · Base {m.base.slice(0,8)}{m.external && " · Submitted from terminal"}</p>
        <details><summary><Mark provider={m.lead.provider}/>{names[m.lead.provider]} · Lead</summary><p>{m.lead.instructions}</p></details>
        {m.error && <p role="alert">{m.error}</p>}
        {m.jobs.map((job,i)=><section key={job.id}>
          <div className="line"><strong><Mark provider={job.role.provider}/>{job.role.name} · {names[job.role.provider]}</strong>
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
    </main>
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
    <label>Instructions<textarea required maxLength={4000} value={r.instructions} onChange={e=>set({...r,instructions:e.target.value})}/></label>
    <p>Saved for future plans. Reassign a pending job to apply an updated worker role.</p>
    {error && <p role="alert">{error}</p>}
    {!initial.name && roles.some(x=>x.name===r.name) && <p role="alert">That name is already taken.</p>}
    <div className="line"><button type="button" onClick={close}>Cancel</button><button className="go" disabled={busy || !r.instructions.trim() || (!initial.name && roles.some(x=>x.name===r.name))}>Save role</button></div>
  </form></dialog>;
}

