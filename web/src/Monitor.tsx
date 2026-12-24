import { useState, type CSSProperties } from "react";
import type { Mission, Role } from "../../src/teamApi";
import "./monitor.css";

const colors = ["#50e5da", "#b89aff", "#ffba72"];
const providers = { codex: "Codex", claude: "Claude", agy: "AGY" };
const role = (name: string, provider: Role["provider"]): Role => ({ name, provider, instructions: "" });
const samples = [
  [role("Architect", "claude"), "Map the checkout flow and define the cart data contract.", "src/cart/types.ts"],
  [role("Builder", "codex"), "Connect the cart drawer to the checkout flow.", "web/Cart.tsx"],
  [role("Tester", "agy"), "Test empty carts and expired checkout sessions.", "tests/cart.test.ts"],
] as const;
function example(step: number): Mission {
  return {
    id: "", created: "", base: "", version: 0, goal: "Build a real-time shopping cart",
    lead: role("lead", "claude"), status: step === 3 ? "reviewing" : "running",
    jobs: samples.map(([role,task,scope], i) => ({
      id: String(i), role, task, scope, path: "", status: i < step ? "returned" : "running",
    })),
  };
}

// Mirrored pixel sprites give each branch a distinct silhouette.
const sprites = [
  ["01000","00100","01111","11011","11111","10111","10010","01100"],
  ["00011","00111","01111","11001","11111","01101","01000","00110"],
  ["10001","01111","11111","10110","11111","01111","01010","11001"],
];
function Sprite({ index }: { index: number }) {
  return <svg width="38" height="32" viewBox="0 0 10 8" fill="currentColor" aria-hidden>
    {sprites[index % 3].map((row,y) => [...row + [...row].reverse().join("")].map((bit,x) =>
      bit === "1" && <rect key={y*10+x} x={x} y={y} width="1.02" height="1.02"/>))}
  </svg>;
}

function Core() {
  return <svg className="core" viewBox="-100 -100 200 200" fill="none" stroke="currentColor" aria-hidden>
    <circle r="92" strokeDasharray="1 5" strokeWidth="4" opacity=".5"/>
    <circle r="82" opacity=".35"/>
    <g className="orbit">
      <circle r="82" strokeDasharray="55 202.6" strokeWidth="3"/>
      <circle cx="82" r="4" fill="white"/>
    </g>
    <g strokeWidth=".85" opacity=".85">
      {Array.from({ length: 36 }, (_,i) => <ellipse key={i} cx="13" rx="52" ry="32" transform={`rotate(${i*10})`}/>)}
    </g>
    <path d="M0 -18 16 -9V9L0 18 -16 9V-9ZM-16 -9 0 0 16 -9M0 0V18" stroke="white" strokeWidth="2"/>
  </svg>;
}

type Props = {
  missions: Mission[]; initial: string; connected: boolean; loaded: boolean;
  setDemo: (demo: boolean) => void; error?: string; open: (id: string) => void;
};
export function Monitor({missions, initial, connected, loaded, error, open, setDemo}: Props) {
  const [choice, choose] = useState(initial || "auto");
  const [pipeline, setPipeline] = useState(false);
  const [step, setStep] = useState(1);
  const current = missions.find(m => m.id === choice) ?? (choice === "demo" ? undefined :
    missions.find(m => ["running","planning","reviewing"].includes(m.status)) ?? missions[0]);
  const m = current ?? example(step);
  return <section className="monitor">
    <div className="monitor-bar">
      <h1>Agent monitor</h1>
      <select aria-label="Delegation to monitor" value={choice} onChange={e => { choose(e.target.value); setDemo(e.target.value === "demo"); }}>
        <option value="auto">Follow active delegation</option>
        {missions.map(item => <option key={item.id} value={item.id}>{item.status} · {item.goal.slice(0,70)}</option>)}
        <option value="demo">Demo mission</option>
      </select>
      <button onClick={() => open(m.id)}>{current ? "Open delegation" : "＋ New delegation"}</button>
    </div>
    {(!connected || error) && <p role="alert">{error || "Connection lost. Live updates paused."}</p>}
    {!loaded && connected && choice !== "demo" ? <p>Loading delegations…</p> : <>
      <div className="monitor-heading">
        <div><small>{current ? connected && !error ? "● Connected · 3s refresh" : "Offline snapshot" : "Demo · simulated agents"}　/　{m.status}</small>
          <h2>{m.goal}</h2></div>
        {!current && <button onClick={() => setStep((step+1)%4)}>{step === 3 ? "Restart demo" : "Next step ▷"}</button>}
        <div className="monitor-switch">{["Network","Stages"].map((label,i) =>
          <button key={label} aria-pressed={pipeline === !!i} onClick={() => setPipeline(!!i)}>{label}</button>)}</div>
      </div>
      {m.error && <p role="alert">{m.error}</p>}
      <Diagram key={m.id} m={m} pipeline={pipeline} active={!current || (connected && !error)}/>
    </>}
  </section>;
}

function Diagram({m, pipeline, active}: {m: Mission; pipeline: boolean; active: boolean}) {
  const [selected, select] = useState<string>();
  const jobs = m.jobs;
  const job = jobs.find(j => j.id === selected);
  const running = jobs.filter(j => j.status === "running").length;
  const returned = jobs.filter(j => j.status === "returned").length;
  const leadBusy = m.status === "planning" || m.status === "reviewing";
  const lead = <button className="lead-node" aria-pressed={!job} onClick={() => select(undefined)}>
    <Core/><strong>Team lead</strong><span>{providers[m.lead.provider]} · {m.status === "running" ? "Awaiting workers" : m.status}</span>
  </button>;
  const workers = jobs.map((j,i) => <button key={j.id} aria-pressed={job === j} onClick={() => select(j.id)}
    style={{"--tone": colors[i%3]} as CSSProperties} className={"worker-node " + j.status}>
    <Sprite index={i}/><span><strong>{j.role.name}</strong>{providers[j.role.provider]}</span>
    <small>{j.status === "returned" ? "✓" : j.status === "failed" ? "!" : "●"} {j.status}</small>
  </button>);
  return <>
    <div className={"scope-map" + (active && (running || leadBusy) ? " moving" : "")}>
      <div className="map-count">{running} running　/　{returned} of {jobs.length} returned</div>
      {pipeline ? <div className="stage-grid">
        <b>Worker</b><b>Assigned</b><b>Execution</b><b>Result</b>
        {jobs.map((j,i) => <div className="stage-row" key={j.id} style={{"--tone": colors[i%3]} as CSSProperties}>
          {workers[i]}<span>Assigned</span><span className={j.status === "running" ? "executing" : ""}>
            {j.status === "pending" ? "Pending" : j.status === "running" ? "Running" : "Ended"}</span>
          <span className={j.status}>{["pending","running"].includes(j.status) ? "—" : j.status}</span>
        </div>)}
        <button className="stage-lead" onClick={() => select(undefined)}>Team lead · {m.status}</button>
      </div> : <div className="network">
        {lead}
        <svg className="wires" viewBox="0 0 600 100" preserveAspectRatio="none" aria-hidden>
          {jobs.map((j,i) => {
            const x = (i+.5)*600/jobs.length;
            const d = `M300 0 C300 64 ${x} 36 ${x} 100`;
            return <g key={j.id} stroke={colors[i%3]} fill="none">
              <path d={d} opacity={j === job ? 1 : .5} strokeWidth="1.5"/>
              {j.status === "running" && <path className="packet" d={d} strokeWidth="3" strokeDasharray="8 92" pathLength="100"/>}
            </g>;
          })}
        </svg>
        <div className="worker-row">{workers}</div>
      </div>}
      {!jobs.length && <p>{m.status === "planning" ? "The lead is planning assignments…" : "No workers assigned."}</p>}
    </div>
    <div className="inspection">
      <small>{job ? providers[job.role.provider] + " · " + job.status : "Team lead · " + providers[m.lead.provider]}</small>
      <h3>{job ? job.role.name : "Mission overview"}</h3>
      {job ? <><p>{job.task}</p><code>{job.scope}</code>
        {job.changes?.length ? <pre>{job.changes.join("\n")}</pre> : null}
        {job.report && <pre>{job.report}</pre>}</> :
        <>{jobs.map(j => <button key={j.id} onClick={() => select(j.id)}><b>{j.role.name}</b> {j.task}</button>)}
          {m.review && <pre>{m.review}</pre>}</>}
    </div>
  </>;
}
