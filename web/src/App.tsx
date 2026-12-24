import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background, Controls, MarkerType, ReactFlow, ReactFlowProvider, useReactFlow,
  type Edge, type OnNodesChange,
} from "@xyflow/react";
import type { GraphResponse, TaskView } from "../../src/api";
import type { Mission } from "../../src/teamApi";
import { layout, visibleFor } from "./layout";
import { TaskNode, type CardNode } from "./TaskNode";
import { NewTaskDialog } from "./NewTaskDialog";
import { basename, Teams, type Draft, type TeamData } from "./Teams";

import { Monitor } from "./Monitor";

const nodeTypes = { task: TaskNode };
type Pos = { x: number; y: number };
type View = "canvas" | "team" | "monitor";

function Board({ project, missions, onDelegate, onOpenMission }: {
  project: number;
  missions: Mission[];
  onDelegate: (task: TaskView) => void;
  onOpenMission: (id: string) => void;
}) {
  const [graph, setGraph] = useState<GraphResponse>({ tasks: [] });
  const [loadError, setLoadError] = useState("");
  const [track, setTrack] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [dragged, setDragged] = useState<Record<string, Pos>>({}); // session-only
  const [runErrors, setRunErrors] = useState<Record<string, string>>({});
  const [dialog, setDialog] = useState(false);
  const plusRef = useRef<HTMLButtonElement>(null);
  const { fitView } = useReactFlow();
  const q = "?project=" + project;

  const latest = useRef(0);
  const refetch = useCallback(async () => {
    const seq = ++latest.current;
    try {
      const res = await fetch("/api/graph" + q).catch((e) => { throw Error(`Cannot reach the server: ${e instanceof Error ? e.message : e}`); });
      const body: GraphResponse = await res.json();
      if (seq !== latest.current) return; // a newer request is on its way
      if (!res.ok) throw Error(body.error ?? `Server error ${res.status}`);
      // On a broken task file keep the last good cards on screen, with the error above them.
      setGraph((prev) => (body.error ? { tasks: prev.tasks, error: body.error } : body));
      setLoadError("");
    } catch (e) {
      if (seq === latest.current) setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, [q]);

  useEffect(() => {
    void refetch();
    const es = new EventSource("/api/events");
    es.onopen = () => void refetch(); // after a reconnect too: events sent while offline are lost
    es.onmessage = () => void refetch(); // every ServerEvent triggers a refetch
    es.onerror = () => setLoadError("Connection lost. Reconnecting…");
    return () => es.close();
  }, [refetch]);

  const tracks = useMemo(() => [...new Set(graph.tasks.map((t) => t.track).filter((x): x is string => !!x))], [graph.tasks]);
  useEffect(() => { if (track && !tracks.includes(track)) setTrack(null); }, [track, tracks]);

  // POSTs to a task route; a refusal is shown on its card.
  async function post(id: string, action: "run" | "runner", body: object) {
    setRunErrors(({ [id]: _, ...rest }) => rest);
    const res = await fetch(`/api/tasks/${encodeURIComponent(id)}/${action}${q}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch((e) => e as Error);
    if (res instanceof Error) return setRunErrors((r) => ({ ...r, [id]: res.message }));
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setRunErrors((r) => ({ ...r, [id]: j.error ?? `Refused (${res.status})` }));
    } else if (action === "runner") await refetch(); // show the saved agent even if the file watcher is off
  }

  const home = useMemo(() => layout(graph.tasks), [graph.tasks]);
  const vis = useMemo(() => visibleFor(graph.tasks, track), [graph.tasks, track]);
  const shown: TaskView[] = graph.tasks.filter((t) => !track || vis.has(t.id));

  const nodes: CardNode[] = shown.map((t) => ({
    id: t.id,
    type: "task",
    position: dragged[t.id] ?? home.get(t.id)!,
    selected: t.id === selected,
    data: {
      task: t, dimmed: vis.get(t.id) === true, runError: runErrors[t.id],
      mission: missions.find((m) => m.task === t.id), // newest first
      onRun: (id: string) => void post(id, "run", {}),
      onRunner: (id: string, runner: string) => post(id, "runner", { runner }),
      onDelegate, onOpenMission,
    },
  }));
  const ids = new Set(shown.map((t) => t.id));
  const edges: Edge[] = shown.flatMap((t) =>
    t.parent_ids.filter((p) => ids.has(p)).map((p) => {
      const hot = selected === p || selected === t.id;
      return {
        id: `${p}->${t.id}`, source: p, target: t.id, type: "default",
        className: hot ? "edge-hot" : "",
        markerEnd: { type: MarkerType.ArrowClosed, color: hot ? "#7c8cff" : "#4a4f5c" },
        style: { stroke: hot ? "#7c8cff" : "#4a4f5c", strokeWidth: hot ? 2 : 1.25 },
      };
    }),
  );

  const onNodesChange: OnNodesChange<CardNode> = (changes) => {
    for (const c of changes)
      if (c.type === "position" && c.position) setDragged((d) => ({ ...d, [c.id]: c.position! }));
  };

  // refit when the set of visible cards changes
  const key = shown.map((t) => t.id).join();
  useEffect(() => { const h = setTimeout(() => fitView({ duration: 200, padding: 0.2 }), 50); return () => clearTimeout(h); }, [key, fitView]);

  const closeDialog = () => { setDialog(false); setTimeout(() => plusRef.current?.focus(), 0); };

  return (
    <div className="app">
      <header>
        <nav className="pills" aria-label="Tracks">
          {[null, ...tracks].map((t) => (
            <button key={t ?? "all"} className={`pill${track === t ? " on" : ""}`} aria-pressed={track === t} onClick={() => setTrack(t)}>
              {t ?? "All"}
            </button>
          ))}
        </nav>
        <button className="fit" onClick={() => fitView({ duration: 200, padding: 0.2 })}>Fit view</button>
      </header>
      {(loadError || graph.error) && (
        <div className="banner" role="alert">
          {loadError || graph.error}{graph.tasks.length ? " Showing the last loaded tasks." : ""}
        </div>
      )}
      {!graph.tasks.length && !graph.error && (
        <div className="empty">No tasks yet. Press + to describe something to plan.</div>
      )}
      <ReactFlow
        nodes={nodes} edges={edges} nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onNodeClick={(_, n) => setSelected(n.id)}
        onPaneClick={() => setSelected(null)}
        fitView minZoom={0.1} proOptions={{ hideAttribution: true }}
      >
        <Background color="#1d2028" gap={24} />
        <Controls showInteractive={false} showFitView={false} />
      </ReactFlow>
      <button ref={plusRef} className="plus primary" aria-label="New task" onClick={() => setDialog(true)}>+</button>
      {dialog && <NewTaskDialog project={project} onClose={closeDialog} onPlanned={() => void refetch()} />}
    </div>
  );
}

/** The one AgentGraph window: projects and views on the left, the task canvas or agent teams on the right. */
export function App() {
  const [project, setProject] = useState(0);
  const [view, setView] = useState<View>(location.pathname === "/monitor" ? "monitor" : location.pathname === "/team" ? "team" : "canvas");
  const [demo, setDemo] = useState(location.pathname === "/monitor" && location.search === "?demo");
  const [team, setTeam] = useState<TeamData>();
  const [connected, setConnected] = useState(true);
  const [mission, setMission] = useState(""); // "" shows the delegation composer
  const [draft, setDraft] = useState<Draft>({ goal: "" });
  const latest = useRef(0);
  const teamView = useRef<HTMLElement>(null);

  const refresh = useCallback(async (full = false) => {
    const seq = ++latest.current;
    try {
      const res = await fetch("/api/team?project=" + project + (full ? "&snapshot" : ""));
      const data = await res.json();
      if (seq !== latest.current) return;
      if (!res.ok) throw Error(data.error);
      setConnected(true);
      setTeam((prev) => ({ ...data, snapshot: data.snapshot ?? prev?.snapshot }));
    } catch { if (seq === latest.current) setConnected(false); }
  }, [project]);

  useEffect(() => {
    void refresh(true);
    const timer = setInterval(() => void refresh(), 3000);
    return () => { clearInterval(timer); latest.current++; };
  }, [refresh]);

  useEffect(() => { history.replaceState(null, "", view === "canvas" ? "/" : "/" + view + (view === "monitor" && demo ? "?demo" : "")); }, [view, demo]);

  function switchTo(i: number) {
    if (project === i) return;
    latest.current++;
    setDemo(false); setTeam(undefined); setMission(""); setDraft({ goal: "" }); setProject(i);
  }
  const openMission = (id: string) => { setDemo(false); setMission(id); setView("team"); };
  // The canvas turns inert when the team view opens, so move focus along with the user.
  const focusTeam = (selector: string) => setTimeout(() => teamView.current?.querySelector<HTMLElement>(selector)?.focus(), 0);
  const delegate = (t: TaskView) => {
    setDraft({ goal: `${t.title}\n\n${t.spec ?? ""}`.trim(), task: t.id });
    openMission("");
    focusTeam(".composer textarea");
  };
  const showMission = (id: string) => { openMission(id); focusTeam("h1"); };
  const projects = team?.projects ?? [];
  const missions = team?.missions ?? [];

  return (
    <div className="shell">
      <aside>
        <div className="brand">
          <svg width="26" height="26" viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden><path d="M6 23 15 6l9 17H6l9-7" />{[[6, 23], [15, 6], [24, 23], [15, 16]].map(([x, y]) => <circle key={x + "-" + y} cx={x} cy={y} r={3} fill="currentColor" />)}</svg>
          AgentGraph
        </div>
        <nav aria-label="Views">
          <button className={view === "monitor" ? "chosen" : ""} aria-current={view === "monitor" ? "page" : undefined} onClick={() => setView("monitor")}>Agent monitor</button>
          <button className={view === "canvas" ? "chosen" : ""} aria-current={view === "canvas" ? "page" : undefined} onClick={() => setView("canvas")}>Task canvas</button>
          <button className={view === "team" ? "chosen" : ""} aria-current={view === "team" ? "page" : undefined} onClick={() => setView("team")}>Agent teams</button>
        </nav>
        <h3>Projects</h3>
        {projects.map((p, i) => <button key={p} className={i === project ? "chosen" : ""} title={p} onClick={() => switchTo(i)}>{basename(p)}</button>)}
        <h3>Delegations</h3>
        <button className={view === "team" && !mission ? "chosen" : ""} onClick={() => openMission("")}>＋ New delegation</button>
        {missions.map((x) => (
          <button key={x.id} className={view === "team" && x.id === mission ? "chosen" : ""} onClick={() => openMission(x.id)}>
            {x.goal.slice(0, 65)}<small>{x.status}{x.task && " · " + x.task} · {new Date(x.created).toLocaleDateString()}</small>
          </button>
        ))}
      </aside>
      <main>
        {/* Both views stay mounted so canvas positions and in-flight team actions survive switching. */}
        <section className="canvas-view" inert={view !== "canvas"}>
          <ReactFlowProvider key={project}>
            <Board project={project} missions={missions} onDelegate={delegate} onOpenMission={showMission} />
          </ReactFlowProvider>
        </section>
        <section className="team-view" ref={teamView} hidden={view !== "team"}>
          <Teams key={project} data={team} connected={connected} path={projects[project] ?? ""} refresh={refresh}
            mission={mission} select={setMission} draft={draft} setDraft={setDraft} />
        </section>
        {view === "monitor" && <Monitor key={project} missions={missions} initial={demo ? "demo" : mission} setDemo={setDemo} connected={connected} loaded={!!team} error={team?.error} open={showMission} />}
      </main>
    </div>
  );
}
