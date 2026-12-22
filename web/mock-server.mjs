// Dev-only stand-in for the real backend: node web/mock-server.mjs (port 4173 or $PORT, serves web/dist too).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const P = (c, t) => ({ completed: c, total: t });
const tasks = [
  { id: "demo-format", title: "Format the CSV export", status: "done", runner: "claude", track: "data", parent_ids: [], progress: P(2, 2), ready: false },
  { id: "demo-catalog", title: "Build the catalog page", status: "planned", runner: "codex", track: "data", parent_ids: ["demo-format"], progress: P(0, 2), ready: true },
  { id: "ui-shell", title: "App shell", status: "in_progress", runner: "claude", track: "ui", parent_ids: [], progress: P(1, 3), ready: false, run: { state: "running" } },
  { id: "ui-broken", title: "Theme tokens", status: "planned", runner: "codex", track: "ui", parent_ids: ["demo-format"], progress: P(0, 1), ready: false, blockedReason: "waiting on App shell", run: { state: "failed", error: "codex exited 1\nboom" } },
  { id: "ui-ok", title: "Docs pass", status: "review", runner: "claude", parent_ids: ["demo-catalog", "ui-shell"], progress: P(1, 1), ready: false, blockedReason: "waiting on parents", run: { state: "succeeded" } },
];
const clients = new Set();
const ping = (e = { type: "graph" }) => clients.forEach((r) => r.write(`data: ${JSON.stringify(e)}\n\n`));
const body = (req) => new Promise((ok) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => ok(s)); });
const json = (res, code, o) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
let failNext = false;

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/api/graph") return json(res, 200, { tasks: tasks.map((t) => ({ spec: `Spec for ${t.title}.`, ...t })) });
  if (url.pathname === "/api/team" && req.method === "POST") return json(res, 501, { error: "The mock server does not run team actions." });
  if (url.pathname === "/api/team") return json(res, 200, { projects: ["mock"], missions: [], roles: [
    { name: "lead", provider: "claude", instructions: "Plan and review." }, { name: "engineer", provider: "codex", instructions: "Implement." }] });
  if (url.pathname === "/api/events") {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
    res.write(": hi\n\n"); clients.add(res); return void req.on("close", () => clients.delete(res));
  }
  if (req.method === "POST" && url.pathname === "/api/plan") {
    const b = JSON.parse(await body(req));
    console.log("plan", b.idea, b.runner, (b.images ?? []).length, "images");
    await new Promise((r) => setTimeout(r, 1500));
    if (b.idea.includes("fail")) return json(res, 500, { error: "planner exploded" });
    const id = `new-${tasks.length}`;
    tasks.push({ id, title: b.idea.slice(0, 40), status: "planned", runner: b.runner ?? "claude", parent_ids: ["demo-catalog"], progress: P(0, 1), ready: true });
    ping(); return json(res, 200, { created: [id] });
  }
  const r = url.pathname.match(/^\/api\/tasks\/([^/]+)\/runner$/);
  if (req.method === "POST" && r) {
    const t = tasks.find((x) => x.id === r[1]);
    const { runner } = JSON.parse(await body(req));
    if (!t || !["claude", "codex", "antigravity"].includes(runner)) return json(res, 400, { error: "bad task or runner" });
    t.runner = runner; ping(); return json(res, 200, { id: t.id });
  }
  const m = url.pathname.match(/^\/api\/tasks\/([^/]+)\/run$/);
  if (req.method === "POST" && m) {
    const t = tasks.find((x) => x.id === m[1]);
    if (!t?.ready) return json(res, 409, { error: "task is not ready" });
    if (t.run?.state === "running") return json(res, 409, { error: `Task ${t.id} is already running` });
    t.run = { state: "running" }; ping({ type: "run-start", id: t.id }); // like the real API, readiness follows status only
    setTimeout(() => { t.run = { state: "succeeded", output: "Changed 2 files. Tests pass." }; ping({ type: "run-exit", id: t.id, state: "succeeded" }); }, 3000);
    res.writeHead(202); return res.end();
  }
  const f = path.join("web/dist", url.pathname === "/" ? "index.html" : url.pathname);
  if (fs.existsSync(f) && fs.statSync(f).isFile()) {
    const types = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html" };
    res.writeHead(200, { "content-type": types[path.extname(f)] ?? "application/octet-stream" });
    return res.end(fs.readFileSync(f));
  }
  res.writeHead(404); res.end();
}).listen(Number(process.env.PORT ?? 4173), "127.0.0.1", () => console.log("mock on " + (process.env.PORT ?? 4173)));
