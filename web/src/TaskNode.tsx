import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import type { TaskView } from "../../src/api";

export type CardData = {
  task: TaskView;
  dimmed: boolean;
  runError?: string;
  onRun: (id: string) => void;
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
  const { task: t, dimmed, runError, onRun } = data;
  const running = t.run?.state === "running";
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
        <span>{t.runner}</span>
        {t.track && <span>{t.track}</span>}
      </div>
      <div className="hint">
        {t.ready ? "Ready to run" : t.status === "done" ? "Complete" : running ? "" : `Blocked${t.blockedReason ? `: ${t.blockedReason}` : ""}`}
      </div>
      {running && <div className="run running" role="status">Running</div>}
      {t.run?.state === "succeeded" && <div className="run ok">Exited OK — review</div>}
      {error && (
        <details className="run fail">
          <summary>Failed — details</summary>
          <pre>{error}</pre>
        </details>
      )}
      {t.ready && !running && (
        <button className="primary nodrag" onClick={() => onRun(t.id)} aria-label={`Run ${t.title}`}>
          Run
        </button>
      )}
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
}
