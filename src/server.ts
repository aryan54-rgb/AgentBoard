import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, statSync, unlinkSync, watch, writeFileSync, type FSWatcher } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { basename, extname, join, resolve, sep } from "node:path";
import type { GraphResponse, PlanRequest, PlanResponse, RunState, ServerEvent, TaskView } from "./api.js";
import { getTask, loadGraph } from "./dag.js";
import { blockedReason, dispatch, type Registry } from "./dispatcher.js";
import { planTasks } from "./planner.js";
import { isId } from "./schema.js";
import { openTeam } from "./team.js";
import { type Action } from "./teamApi.js";
import { checkoutSnapshot } from "./worktrees.js";

type Run = NonNullable<TaskView["run"]>;
const MAX_BODY = 16 * 1024 * 1024;
const MAX_IMAGE = 5 * 1024 * 1024;
const MAX_IMAGES = 8;
const MAX_OUTPUT = 4096;
const localHosts = new Set(["localhost", "127.0.0.1"]);
const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json",
};

class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function hostname(value: string): string {
  try { return new URL(value.includes("://") ? value : `http://${value}`).hostname; } catch { return ""; }
}

function readBody(req: IncomingMessage): Promise<unknown> {
  if (!/^application\/json\s*(;|$)/i.test(req.headers["content-type"] ?? "")) {
    return Promise.reject(new HttpError(415, "Content-Type must be application/json"));
  }
  return new Promise((ok, fail) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY) { fail(new HttpError(413, "Body too large")); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try { ok(JSON.parse(Buffer.concat(chunks).toString("utf8"))); } catch { fail(new HttpError(400, "Invalid JSON")); }
    });
    req.on("error", fail);
  });
}

function saveImages(root: string, images: unknown): { files: string[]; spec: string } {
  if (images === undefined) return { files: [], spec: "" };
  if (!Array.isArray(images) || images.length > MAX_IMAGES) throw new HttpError(400, `At most ${MAX_IMAGES} images`);
  const dir = join(root, ".agentgraph", "assets");
  const files: string[] = [];
  const links: string[] = [];
  try {
    for (const image of images) {
      const { name, dataBase64 } = (image ?? {}) as Record<string, unknown>;
      if (typeof name !== "string" || typeof dataBase64 !== "string" || name !== basename(name) ||
          name.includes("\\") || !/\.(png|jpe?g|gif|webp)$/i.test(name)) {
        throw new HttpError(400, "Invalid image name or data");
      }
      const data = Buffer.from(dataBase64, "base64");
      if (!data.length || data.length > MAX_IMAGE) throw new HttpError(400, `Image ${name} must be 1 byte to 5 MB`);
      const file = `${randomBytes(6).toString("hex")}-${name.replace(/[^\w.-]/g, "_")}`;
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, file), data);
      files.push(join(dir, file));
      links.push(`![${name.replace(/[^\w.-]/g, "_")}](../assets/${file})`);
    }
  } catch (error) {
    files.forEach(f => unlinkSync(f));
    throw error;
  }
  return { files, spec: links.join("\n") };
}

export async function startServer(
  root: string,
  opts: { port?: number; registry?: Registry; planner?: typeof planTasks; projects?: string[] } = {},
): Promise<{ port: number; close(): Promise<void> }> {
  const planner = opts.planner ?? planTasks;
  const runs = new Map<string, Run>();
  const clients = new Set<ServerResponse>();
  const teams = opts.projects?.map(path => openTeam(path));
  const dist = resolve(teams ? join(import.meta.dirname, "../..") : root, "web", "dist");

  const emit = (event: ServerEvent) => {
    for (const res of clients) res.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  function graph(): GraphResponse {
    try {
      const all = loadGraph(root);
      return {
        tasks: all.map(t => {
          const reason = blockedReason(all, t);
          const run = runs.get(t.id);
          return {
            id: t.id, title: t.title, status: t.status, runner: t.runner,
            ...(t.track === undefined ? {} : { track: t.track }),
            parent_ids: t.parent_ids, progress: t.progress, ready: !reason,
            ...(reason ? { blockedReason: reason } : {}),
            ...(run ? { run } : {}),
          };
        }),
      };
    } catch (error) {
      return { tasks: [], error: error instanceof Error ? error.message : String(error) };
    }
  }

  function startRun(id: string) {
    const tasks = loadGraph(root);
    const task = tasks.find(t => t.id === id);
    if (!task) throw new HttpError(404, `Unknown task: ${id}`);
    const reason = blockedReason(tasks, task);
    if (reason) throw new HttpError(409, reason);
    if (runs.get(id)?.state === "running") throw new HttpError(409, `Task ${id} is already running`);
    runs.set(id, { state: "running" });
    emit({ type: "run-start", id });
    const finish = (state: Exclude<RunState, "running">, extra: Partial<Run>, error?: string) => {
      runs.set(id, { state, ...extra });
      emit({ type: "run-exit", id, state, ...(error === undefined ? {} : { error }) });
    };
    // shortcut: output is only the final result, no live stdout streaming; upgrade when runners expose a stream.
    dispatch(root, tasks, getTask(tasks, id), true, opts.registry).then(
      out => finish("succeeded", { output: out.slice(-MAX_OUTPUT) }),
      (e: unknown) => {
        const message = e instanceof Error ? e.message : String(e);
        finish("failed", { error: message }, message);
      },
    );
  }

  let planning = false; // one planner call at a time: they race on ids and cost quota
  async function plan(req: IncomingMessage): Promise<PlanResponse> {
    const body = (await readBody(req)) as Partial<PlanRequest> | null;
    if (!body || typeof body.idea !== "string" || !body.idea.trim()) throw new HttpError(400, "idea is required");
    if (planning) throw new HttpError(409, "A plan is already running");
    const { files, spec } = saveImages(root, body.images);
    planning = true;
    try {
      return { created: await planner(root, body.idea, { runner: body.runner, extraSpec: spec || undefined }) };
    } catch (error) {
      for (const f of files) try { unlinkSync(f); } catch { /* already gone */ }
      throw new HttpError(400, error instanceof Error ? error.message : String(error));
    } finally {
      planning = false;
    }
  }

  function serveStatic(pathname: string, res: ServerResponse) {
    if (!statSync(dist, { throwIfNoEntry: false })?.isDirectory()) {
      res.writeHead(404, { "content-type": "text/plain" }).end("Web UI not built. Run `npm run build:web`.");
      return;
    }
    let file: string;
    try { file = resolve(dist, "." + decodeURIComponent(pathname)); } catch { throw new HttpError(400, "Bad path"); }
    if (file !== dist && !file.startsWith(dist + sep)) throw new HttpError(403, "Forbidden");
    if (!statSync(file, { throwIfNoEntry: false })?.isFile()) file = join(dist, "index.html");
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  }

  const json = (res: ServerResponse, status: number, body: unknown) =>
    res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));

  const server = createServer(async (req, res) => {
    try {
      const origin = req.headers.origin;
      if (!localHosts.has(hostname(req.headers.host ?? "")) || (origin !== undefined && !localHosts.has(hostname(origin)))) {
        throw new HttpError(403, "Forbidden host");
      }
      const url = new URL(req.url ?? "/", "http://localhost");
      const { pathname } = url;
      if (teams && pathname.startsWith("/api/")) {
        if (pathname !== "/api/team") throw new HttpError(404, "Unknown team endpoint");
        if (origin && origin !== "http://" + req.headers.host) throw new HttpError(403, "Use the local dashboard");
        if (req.method === "GET") {
          const selected = Number(url.searchParams.get("project"));
          const team = teams[selected];
          if (!team) throw new HttpError(404, "Unknown project");
          return json(res, 200, { projects: teams.map(t => t.root), ...team.read(),
            ...(url.searchParams.has("snapshot") ? { snapshot: checkoutSnapshot(team.root) } : {}) });
        }
        if (req.method !== "POST") throw new HttpError(405, "Method not allowed");
        const body = await readBody(req) as { project: string; action: Action };
        const team = teams.find(t => t.root === body?.project);
        if (!team || !body?.action) throw new HttpError(400, "Invalid project or action");
        try { return json(res, 200, await team.act(body.action)); }
        catch (e) { throw new HttpError(400, e instanceof Error ? e.message : String(e)); }
      }
      const runMatch = /^\/api\/tasks\/([^/]+)\/run$/.exec(pathname);
      if (req.method === "GET" && pathname === "/api/graph") return json(res, 200, graph());
      if (req.method === "GET" && pathname === "/api/events") {
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
        res.write(": connected\n\n");
        clients.add(res);
        req.on("close", () => clients.delete(res));
        return;
      }
      if (req.method === "POST" && pathname === "/api/plan") return json(res, 200, await plan(req));
      if (req.method === "POST" && runMatch) {
        let id: string;
        try { id = decodeURIComponent(runMatch[1]!); } catch { throw new HttpError(400, "Bad id"); }
        if (!isId(id)) throw new HttpError(400, "Invalid task id");
        await readBody(req);
        startRun(id);
        return json(res, 202, { id });
      }
      if (pathname.startsWith("/api/")) throw new HttpError(404, "Not found");
      if (req.method !== "GET") throw new HttpError(405, "Method not allowed");
      serveStatic(pathname, res);
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (!res.headersSent) json(res, status, { error: error instanceof Error ? error.message : String(error) });
      else res.end();
    }
  });

  // Debounced graph events from task file changes. shortcut: any fs.watch event triggers a refetch, no diffing.
  let watcher: FSWatcher | undefined;
  let timer: NodeJS.Timeout | undefined;
  await new Promise<void>((ok, fail) => {
    server.once("error", fail);
    server.listen(opts.port ?? 4173, "127.0.0.1", ok);
  });
  if (!teams) try {
    watcher = watch(join(root, ".agentgraph", "tasks"), () => {
      clearTimeout(timer);
      timer = setTimeout(() => emit({ type: "graph" }), 100);
    });
    watcher.on("error", () => watcher?.close());
  } catch { /* tasks dir missing: no live updates until restart */ }
  const keepalive = setInterval(() => { for (const res of clients) res.write(": keepalive\n\n"); }, 15000);

  const address = server.address();
  return {
    port: typeof address === "object" && address ? address.port : 0,
    close: () => new Promise<void>(ok => {
      clearInterval(keepalive);
      clearTimeout(timer);
      watcher?.close();
      for (const res of clients) res.end();
      server.close(() => ok());
      server.closeAllConnections();
    }),
  };
}
