import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import type { GraphResponse, ServerEvent } from "../src/api.js";
import type { Registry } from "../src/dispatcher.js";
import { startServer } from "../src/server.js";

function task(root: string, id: string, status: string, runner: string, parents: string[] = []) {
  writeFileSync(join(root, ".agentgraph", "tasks", id + ".md"), `---
id: ${id}
title: Task ${id}
runner: ${runner}
parent_ids: [${parents.join(", ")}]
status: ${status}
branch: feat/${id}
worktree: ../wt-${id}
---
## Spec
Work on ${id}
## Checklist
- [ ] Check ${id}
## Handoff Summary
none
`);
}

async function setup(t: TestContext, registry: Registry = {}, planner?: Parameters<typeof startServer>[1] extends infer O ? O extends { planner?: infer P } ? P : never : never) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), "agentgraph server ")));
  const root = join(base, "project");
  mkdirSync(join(root, ".agentgraph", "tasks"), { recursive: true });
  task(root, "a", "planned", "claude");
  task(root, "b", "planned", "codex");
  task(root, "c", "planned", "claude", ["a"]);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "pipe" });
  git("init", "-b", "main");
  git("config", "core.hooksPath", join(root, "no-hooks"));
  git("add", ".agentgraph");
  git("-c", "user.name=T", "-c", "user.email=t@example.invalid", "commit", "--no-gpg-sign", "-m", "fixture");
  const server = await startServer(root, { port: 0, registry, ...(planner ? { planner } : {}) });
  t.after(async () => { await server.close(); rmSync(base, { recursive: true, force: true, maxRetries: 3 }); });
  const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    new Promise<{ status: number; body: any }>((ok, fail) => {
      const req = request({ host: "127.0.0.1", port: server.port, method, path, headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers } }, res => {
        let text = "";
        res.on("data", c => text += c);
        res.on("end", () => ok({ status: res.statusCode!, body: text ? JSON.parse(text) : undefined }));
      });
      req.on("error", fail);
      req.end(body === undefined ? undefined : JSON.stringify(body));
    });
  function events() {
    const seen: ServerEvent[] = [];
    const waiters: (() => void)[] = [];
    const req = request({ host: "127.0.0.1", port: server.port, path: "/api/events" }, res => {
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => {
        for (const line of chunk.split("\n")) if (line.startsWith("data: ")) seen.push(JSON.parse(line.slice(6)));
        waiters.splice(0).forEach(w => w());
      });
    });
    req.end();
    t.after(() => req.destroy());
    return {
      seen,
      async until(pred: (e: ServerEvent[]) => boolean) {
        const deadline = Date.now() + 5000;
        while (!pred(seen)) {
          assert.ok(Date.now() < deadline, "timed out waiting for events");
          await new Promise<void>(ok => { waiters.push(ok); setTimeout(ok, 50); });
        }
      },
    };
  }
  return { root, git, call, events };
}

test("graph shape, blocked and invalid ids, bad host", async t => {
  const { call } = await setup(t);
  const graph = (await call("GET", "/api/graph")).body as GraphResponse;
  assert.deepEqual(graph.tasks.map(x => x.id), ["a", "b", "c"]);
  assert.equal(graph.tasks.find(x => x.id === "c")!.ready, false);
  assert.match(graph.tasks.find(x => x.id === "c")!.blockedReason!, /Waiting for parents: a/);
  assert.equal((await call("POST", "/api/tasks/c/run", {})).status, 409);
  assert.equal((await call("POST", "/api/tasks/nope/run", {})).status, 404);
  assert.equal((await call("POST", "/api/tasks/..%2F..%2Fx/run", {})).status, 400);
  assert.equal((await call("POST", "/api/tasks/a/run")).status, 415);
  assert.equal((await call("GET", "/api/graph", undefined, { host: "evil.example" })).status, 403);
  assert.equal((await call("GET", "/api/graph", undefined, { origin: "http://evil.example" })).status, 403);
});

test("independent tasks run concurrently with per-id events and a clean main checkout", async t => {
  let release!: () => void;
  const gate = new Promise<void>(ok => release = ok);
  const started: string[] = [];
  const { call, events, git } = await setup(t, {
    claude: { async run() { started.push("a"); await gate; return "done a"; } },
    codex: { async run() { started.push("b"); await gate; throw new Error("boom b"); } },
  });
  const ev = events();
  assert.equal((await call("POST", "/api/tasks/a/run", {})).status, 202);
  assert.equal((await call("POST", "/api/tasks/b/run", {})).status, 202);
  assert.equal((await call("POST", "/api/tasks/a/run", {})).status, 409);
  await ev.until(() => started.length === 2); // both inside their runners at once
  release();
  await ev.until(s => s.filter(e => e.type === "run-exit").length === 2);
  assert.ok(ev.seen.some(e => e.type === "run-start" && e.id === "a"));
  assert.ok(ev.seen.some(e => e.type === "run-exit" && e.id === "a" && e.state === "succeeded"));
  assert.ok(ev.seen.some(e => e.type === "run-exit" && e.id === "b" && e.state === "failed" && /boom b/.test(e.error!)));
  const graph = (await call("GET", "/api/graph")).body as GraphResponse;
  assert.equal(graph.tasks.find(x => x.id === "a")!.run?.output, "done a");
  assert.match(graph.tasks.find(x => x.id === "b")!.run!.error!, /boom b/);
  assert.equal(git("status", "--porcelain").toString().replace(/.*\.agentgraph.*\n?/g, "").trim(), "");
});

test("plan saves images, passes links, and removes them when planning fails", async t => {
  let extra: string | undefined;
  const { root, call } = await setup(t, {}, async (_r, _i, o) => { extra = o?.extraSpec; throw new Error("no planner"); });
  const png = Buffer.from("x").toString("base64");
  const res = await call("POST", "/api/plan", { idea: "hi", images: [{ name: "shot.png", dataBase64: png }] });
  assert.equal(res.status, 400);
  assert.match(res.body.error, /no planner/);
  assert.match(extra!, /^!\[shot\.png\]\(\.\.\/assets\/[0-9a-f]+-shot\.png\)$/);
  const assets = join(root, ".agentgraph", "assets");
  assert.deepEqual(existsSync(assets) ? readdirSync(assets) : [], []);
  for (const name of ["../x.png", "a.exe", "a\\b.png"]) {
    assert.equal((await call("POST", "/api/plan", { idea: "hi", images: [{ name, dataBase64: png }] })).status, 400);
  }
});

test("a graph event arrives after a task file changes", async t => {
  const { root, call, events } = await setup(t);
  const ev = events();
  await call("GET", "/api/graph");
  task(root, "d", "planned", "claude");
  await ev.until(s => s.some(e => e.type === "graph"));
});

test("one server holds the canvas and team of every project", async t => {
  const { root, call } = await setup(t);
  const other = join(root, "..", "other");
  mkdirSync(join(other, ".agentgraph", "tasks"), { recursive: true });
  task(other, "z", "planned", "codex");
  const server = await startServer(root, { port: 0, projects: [root, other] });
  t.after(() => server.close());
  const get = async (path: string) => (await fetch(`http://127.0.0.1:${server.port}${path}`)).json();
  assert.deepEqual((await get("/api/graph")).tasks.map((x: { id: string }) => x.id), ["a", "b", "c"]);
  assert.deepEqual((await get("/api/graph?project=1")).tasks.map((x: { id: string }) => x.id), ["z"]);
  assert.equal((await get("/api/graph?project=1")).tasks[0].spec, "Work on z");
  assert.equal((await fetch(`http://127.0.0.1:${server.port}/api/graph?project=2`)).status, 404);
  const team = await get("/api/team?project=0");
  assert.deepEqual(team.projects, [root, other]);
  assert.equal(team.roles[0].name, "lead");
  const outside = await get("/api/team?project=1"); // not a Git repository: canvas still works
  assert.deepEqual([outside.roles, outside.missions], [[], []]);
  assert.match(outside.error, /git/i);
  assert.equal((await call("GET", "/api/team")).status, 200); // the first setup server serves teams too
});

test("assigning an agent rewrites only the runner line", async t => {
  const { root, call } = await setup(t);
  const file = join(root, ".agentgraph", "tasks", "a.md");
  const before = readFileSync(file, "utf8");
  assert.equal((await call("POST", "/api/tasks/a/runner", { runner: "codex" })).status, 200);
  assert.equal(readFileSync(file, "utf8"), before.replace("runner: claude", "runner: codex"));
  assert.equal((await call("POST", "/api/tasks/a/runner", { runner: "gpt" })).status, 400);
  assert.equal((await call("POST", "/api/tasks/nope/runner", { runner: "codex" })).status, 404);
  assert.equal((await call("POST", "/api/tasks/a/runner?project=9", { runner: "codex" })).status, 404);
  assert.deepEqual(readdirSync(join(root, ".agentgraph", "tasks")).sort(), ["a.md", "b.md", "c.md"]);
});

test("a runner without live support is refused before any run starts", async t => {
  const { call, events } = await setup(t, { claude: { async run() { return "ok"; } } });
  const ev = events();
  await call("GET", "/api/graph");
  const res = await call("POST", "/api/tasks/b/run", {}); // b uses codex, which is not registered here
  assert.equal(res.status, 409);
  assert.match(res.body.error, /No live runner for codex/);
  assert.equal(((await call("GET", "/api/graph")).body as GraphResponse).tasks.find(x => x.id === "b")!.run, undefined);
  assert.ok(!ev.seen.some(e => e.type === "run-start"));
});
