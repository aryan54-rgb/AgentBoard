import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background, Controls, MarkerType, ReactFlow, ReactFlowProvider, useReactFlow,
  type Edge, type OnNodesChange,
} from "@xyflow/react";
import type { GraphResponse, TaskView } from "../../src/api";
import { layout, visibleFor } from "./layout";
import { TaskNode, type CardNode } from "./TaskNode";
import { NewTaskDialog } from "./NewTaskDialog";

const nodeTypes = { task: TaskNode };
type Pos = { x: number; y: number };

function Board() {
  const [graph, setGraph] = useState<GraphResponse>({ tasks: [] });
  const [loadError, setLoadError] = useState("");
  const [track, setTrack] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [dragged, setDragged] = useState<Record<string, Pos>>({}); // session-only
  const [runErrors, setRunErrors] = useState<Record<string, string>>({});
  const [dialog, setDialog] = useState(false);
  const plusRef = useRef<HTMLButtonElement>(null);
  const { fitView } = useReactFlow();

  const refetch = useCallback(async () => {
    try {
      const res = await fetch("/api/graph");
      setGraph(await res.json());
      setLoadError("");
    } catch (e) {
      setLoadError(`Cannot reach the server: ${e instanceof Error ? e.message : e}`);
    }
  }, []);

  useEffect(() => {
    void refetch();
    const es = new EventSource("/api/events");
    es.onmessage = () => void refetch(); // every ServerEvent triggers a refetch
    return () => es.close();
  }, [refetch]);

  const tracks = useMemo(() => [...new Set(graph.tasks.map((t) => t.track).filter((x): x is string => !!x))], [graph.tasks]);
  useEffect(() => { if (track && !tracks.includes(track)) setTrack(null); }, [track, tracks]);

  async function run(id: string) {
    setRunErrors(({ [id]: _, ...rest }) => rest);
    const res = await fetch(`/api/tasks/${encodeURIComponent(id)}/run`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch((e) => e as Error);
    if (res instanceof Error) return setRunErrors((r) => ({ ...r, [id]: res.message }));
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setRunErrors((r) => ({ ...r, [id]: j.error ?? `Run refused (${res.status})` }));
    }
  }

  const home = useMemo(() => layout(graph.tasks), [graph.tasks]);
  const vis = useMemo(() => visibleFor(graph.tasks, track), [graph.tasks, track]);
  const shown: TaskView[] = graph.tasks.filter((t) => !track || vis.has(t.id));

  const nodes: CardNode[] = shown.map((t) => ({
    id: t.id,
    type: "task",
    position: dragged[t.id] ?? home.get(t.id)!,
    selected: t.id === selected,
    data: { task: t, dimmed: vis.get(t.id) === true, runError: runErrors[t.id], onRun: (id: string) => void run(id) },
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
      {(graph.error || loadError) && <div className="banner" role="alert">{graph.error ?? loadError}</div>}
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
      {dialog && <NewTaskDialog onClose={closeDialog} onPlanned={() => void refetch()} />}
    </div>
  );
}

export const App = () => (
  <ReactFlowProvider>
    <Board />
  </ReactFlowProvider>
);
