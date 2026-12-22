import { useEffect, useRef, useState } from "react";
import type { PlanRequest } from "../../src/api";

type Img = { name: string; dataBase64: string; url: string };
const FOCUSABLE = "button, textarea, select, input, summary, [tabindex]:not([tabindex='-1'])";

function readImage(file: File): Promise<Img> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const url = String(r.result);
      resolve({ name: file.name || "pasted.png", dataBase64: url.slice(url.indexOf(",") + 1), url });
    };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

export function NewTaskDialog({ project, onClose, onPlanned }: { project: number; onClose: () => void; onPlanned: () => void }) {
  const [idea, setIdea] = useState("");
  const [runner, setRunner] = useState("");
  const [images, setImages] = useState<Img[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLTextAreaElement>(null);

  useEffect(() => first.current?.focus(), []);

  async function submit() {
    if (busy) return;
    if (!idea.trim()) return setError("Describe what to plan first.");
    setBusy(true);
    setError("");
    try {
      const body: PlanRequest = {
        idea: idea.trim(),
        ...(runner ? { runner: runner as PlanRequest["runner"] } : {}),
        ...(images.length ? { images: images.map(({ name, dataBase64 }) => ({ name, dataBase64 })) } : {}),
      };
      const res = await fetch("/api/plan?project=" + project, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error ?? `Planning failed (${res.status})`);
      }
      onPlanned();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e)); // draft is kept
      setBusy(false);
    }
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.stopPropagation();
      if (!busy) onClose(); // shortcut: Escape ignored mid-plan, add AbortController to cancel
    } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void submit();
    } else if (e.key === "Tab") {
      const els = [...box.current!.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !(el as HTMLButtonElement).disabled);
      const firstEl = els[0], last = els[els.length - 1];
      if (e.shiftKey && document.activeElement === firstEl) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); firstEl.focus(); }
    }
  }

  async function onPaste(e: React.ClipboardEvent) {
    const files = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
    if (!files.length) return; // plain text pastes normally
    e.preventDefault();
    const read = await Promise.all(files.map(readImage));
    setImages((cur) => [...cur, ...read]);
  }

  return (
    <div className="backdrop">
      <div
        ref={box}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nt-title"
        onKeyDown={onKeyDown}
        onPaste={onPaste}
      >
        <h2 id="nt-title">New task</h2>
        <label htmlFor="nt-idea">What should we plan?</label>
        <textarea id="nt-idea" ref={first} value={idea} rows={6} disabled={busy} onChange={(e) => setIdea(e.target.value)} />
        {images.length > 0 && (
          <ul className="thumbs" aria-label="Attached images">
            {images.map((im, i) => (
              <li key={i}>
                <img src={im.url} alt={`Attachment ${im.name}`} />
                <button type="button" aria-label={`Remove ${im.name}`} onClick={() => setImages(images.filter((_, j) => j !== i))}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <details>
          <summary>Adv</summary>
          <label htmlFor="nt-runner">Runner override</label>
          <select id="nt-runner" value={runner} disabled={busy} onChange={(e) => setRunner(e.target.value)}>
            <option value="">Auto</option>
            <option value="claude">claude</option>
            <option value="codex">codex</option>
            <option value="antigravity">antigravity</option>
          </select>
        </details>
        {error && <p className="err" role="alert">{error}</p>}
        <div className="actions">
          <span className="keys">Ctrl+Enter plan · Esc cancel</span>
          <button type="button" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="primary" onClick={() => void submit()} disabled={busy}>
            {busy ? "Planning… this can take a minute" : "Plan"}
          </button>
        </div>
      </div>
    </div>
  );
}
