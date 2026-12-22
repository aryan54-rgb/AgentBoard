import { useRef, useState } from "react";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import type { TaskView } from "../../src/api";
import type { Mission } from "../../src/teamApi";

export type CardData = {
  task: TaskView;
  dimmed: boolean;
  runError?: string;
  mission?: Mission; // latest team delegation made from this task
  onRun: (id: string) => void;
  onRunner: (id: string, runner: string) => Promise<void>;
  onDelegate: (task: TaskView) => void;
  onOpenMission: (id: string) => void;
} & Record<string, unknown>;
export type CardNode = Node<CardData, "task">;

const statusText: Record<string, string> = {
  planned: "Planned",
  queued: "Queued",
  in_progress: "In progress",
  review: "In review",
  done: "Done",
};

export function TaskNode({ data, selected }: NodeProps<CardNode>) {
  const { task: t, dimmed, runError, mission, onRun, onRunner, onDelegate, onOpenMission } = data;
  const running = t.run?.state === "running";
  const succeeded = t.run?.state === "succeeded";
  const [choice, setChoice] = useState<string>(); // picked agent, shown until the save settles
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  function pick(runner: string) {
    setChoice(runner);
    clearTimeout(timer.current);
    // Arrow keys on a closed select fire change on every press: save only where the user stops.
    timer.current = setTimeout(() => {
      if (runner === t.runner) setChoice(undefined);
      else void onRunner(t.id, runner).finally(() => setChoice(undefined));
    }, 600);
  }
  const error = runError ?? (t.run?.state === "failed" ? (t.run.error ?? "Run failed") : undefined);
  return (
    <div className={`card${selected ? " sel" : ""}${dimmed ? " dim" : ""}`} data-status={t.status}>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <div className="row">
        <h3 title={t.id}>{t.title}</h3>
        <span className="badge" aria-label={`${t.progress.completed} of ${t.progress.total} done`}>
          {t.progress.completed}/{t.progress.total}
        </span>
      </div>
      <div className="meta">
        <span className="status">{statusText[t.status] ?? t.status}</span>
        <select className="nodrag" aria-label={`Agent for ${t.title}`} value={choice ?? t.runner} disabled={running}
          onChange={(e) => pick(e.target.value)}>
          {["claude", "codex", "antigravity"].map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        {t.track && <span>{t.track}</span>}
      </div>
      <div className="hint">
        {running || succeeded ? "" : t.ready ? "Ready to run" : t.status === "done" ? "Complete" : `Blocked${t.blockedReason ? `: ${t.blockedReason}` : ""}`}
      </div>
      {running && <div className="run running" role="status">Running</div>}
      {succeeded && (
        <details className="run ok">
          <summary>Exited OK — review</summary>
          {t.run?.output && <pre>{t.run.output}</pre>}
          {/* Rerun only after opening the result, so a finished run is never repeated by accident. */}
          {t.ready && <button className="nodrag" onClick={() => onRun(t.id)} aria-label={`Run ${t.title} again`}>Run again</button>}
        </details>
      )}
      {error && (
        <details className="run fail">
          <summary>Failed — details</summary>
          <pre>{error}</pre>
        </details>
      )}
      {mission && (
        <button className="team-link nodrag" onClick={() => onOpenMission(mission.id)}>
          Team · {mission.status}{mission.jobs.length ? ` · ${mission.jobs.filter((j) => j.status === "returned").length}/${mission.jobs.length} jobs back` : ""}
        </button>
      )}
      <div className="actions">
        {t.ready && !running && !succeeded && (
          <button className="primary nodrag" onClick={() => onRun(t.id)} aria-label={`Run ${t.title}`}>
            Run
          </button>
        )}
        {t.status !== "done" && !running && (
          <button className="nodrag" onClick={() => onDelegate(t)} aria-label={`Delegate ${t.title} to the agent team`}>
            Delegate to team
          </button>
        )}
      </div>
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
}
