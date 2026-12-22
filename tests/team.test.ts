import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, realpathSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openTeam } from "../src/team.js";
import { startServer } from "../src/server.js";
import type { Runner } from "../src/runners/types.js";

function fixture(t: TestContext) {
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), "team test ")));
  t.after(()=>rmSync(dir,{recursive:true, force:true, maxRetries:3}));
  const root = join(dir,"repo");
  mkdirSync(root);
  const git = (...args:string[])=>execFileSync("git",args,{cwd:root,stdio:"pipe"});
  git("init","-b","main");
  git("config","core.hooksPath",join(dir,"hooks"));
  const commit = ()=>git("-c","user.name=T","-c","user.email=t@example.org","commit","--allow-empty","--no-gpg-sign","-m","base");
  commit();
  return {root,commit};
}
function providers(lead:Runner,worker:Runner) {
  return { leads:{claude:lead,codex:lead,agy:lead}, workers:{claude:worker,codex:worker,agy:worker} };
}
const jobs = [{role:"engineer",scope:"src",task:"Implement"}, {role:"tester",scope:"tests",task:"Verify"}];
test("lead delegates to parallel workers, preserves failure edits, review sees both reports", async t=>{
  const {root}=fixture(t);
  const leads:string[]=[];
  const lead:Runner={async run({prompt,cwd}){
    assert.equal(cwd,root);
    leads.push(prompt);
    return leads.length===1 ? JSON.stringify({jobs}) : "Inspect both checkouts";
  }};
  const paths:string[]=[];
  let release!: () => void;
  const both=new Promise<void>(resolve => { release=resolve; });
  const worker:Runner={async run({cwd,prompt}){
    paths.push(cwd);
    if(paths.length===2) release();
    await both;
    writeFileSync(join(cwd,"output"),"partial work");
    if(prompt.includes("Verify")) throw Error("quota exhausted");
    return "implemented";
  }};
  const agents=providers(lead,worker);
  const team=openTeam(root,agents);
  await team.act({type:"role",role:{name:"qa",provider:"agy",instructions:"Review test results"}});
  await assert.rejects(team.act({type:"plan",goal:"Demo",task:"../x"}),/Invalid task id/);
  await team.act({type:"plan",goal:"Demo",task:"canvas-node"});
  const m=team.read().missions[0]!;
  assert.equal(m.status,"proposed");
  assert.equal(m.task,"canvas-node");
  assert.equal(paths.length,0);
  assert.match(leads[0]!,/Review test results/);
  await team.act({type:"assign",id:m.id,version:m.version,index:1,role:"qa"});
  await assert.rejects(team.act({type:"run",id:m.id,version:m.version}),/changed/);
  const run={type:"run" as const,id:m.id,version:m.version+1};
  const pending=team.act(run);
  await assert.rejects(team.act(run));
  await pending;
  const after=openTeam(root,agents).read().missions[0]!;
  assert.equal(after.status,"review");
  assert.deepEqual(after.jobs.map(j=>j.status),["returned","failed"]);
  assert.equal(after.jobs[1]?.role.provider,"agy");
  assert.equal(new Set(paths).size,2);
  assert.ok(paths.every(p=>existsSync(join(p,"output"))));
  assert.ok(!existsSync(join(root,"output")));
  assert.equal(leads.length,1);
  const resumed:string[]=[];
  agents.workers.codex={async run({cwd,prompt}){
    assert.match(prompt,/prior attempt/);
    assert.ok(existsSync(join(cwd,"output")));
    resumed.push(cwd);
    return "verified remaining work";
  }};
  await team.act({type:"resume",id:m.id,index:1,role:"tester",version:after.version});
  assert.deepEqual(resumed,[after.jobs[1]!.path]);
  const retry=team.read().missions[0]!;
  assert.equal(retry.jobs[1]?.status,"returned");
  await team.act({type:"review",id:m.id,version:retry.version});
  assert.match(leads[1]!,/quota exhausted/);
  assert.match(leads[1]!,/implemented/);
  assert.match(leads[1]!,/output/);
  assert.equal(team.read().missions[0]?.review,"Inspect both checkouts");
});
test("an existing agent can propose work without a new provider call",async t=>{
  const {root}=fixture(t);
  const runner:Runner={ async run(){ throw Error("Should not start"); } };
  const team=openTeam(root,providers(runner,runner));
  await team.act({type:"propose",goal:"demo",jobs});
  const m=team.read().missions[0]!;
  assert.equal(m.status,"proposed");
  assert.equal(m.external,true);
  assert.equal(m.ownerPid,undefined);
  assert.ok(m.jobs.every(j=>!existsSync(j.path)));
});
test("rejects unknown roles, excessive fan-out and changed base",async t=>{
  const {root,commit}=fixture(t);
  const queue=[[{...jobs[0],role:"lead"}],[...jobs,...jobs],jobs];
  const runner:Runner={async run(){return JSON.stringify({jobs:queue.shift()});}};
  const team=openTeam(root,providers(runner,runner));
  for(const status of ["failed","failed","proposed"]){
    await team.act({type:"plan",goal:"demo"});
    assert.equal(team.read().missions[0]?.status,status);
  }
  const m=team.read().missions[0]!;
  commit();
  await assert.rejects(team.act({type:"run",id:m.id,version:m.version}),/HEAD moved/);
});
test("dashboard only updates selected projects and shares state with terminal",async t=>{
  const a=fixture(t),b=fixture(t);
  const server=await startServer(a.root,{port:0,projects:[a.root,b.root]});
  t.after(()=>server.close());
  const url="http://127.0.0.1:"+server.port+"/api/team";
  const post=(project:string,origin:string)=>fetch(url,{method:"POST",headers:{origin,"content-type":"application/json"},
    body:JSON.stringify({project,action:{type:"role",role:{name:"lead",provider:"codex",instructions:"Plan"}}})});
  const origin=new URL(url).origin;
  assert.equal((await post(a.root,"http://localhost:9999")).status,403);
  assert.equal((await post("other",origin)).status,400);
  assert.equal((await post(b.root,origin)).status,200);
  assert.equal(openTeam(a.root).read().roles[0]?.provider,"claude");
  assert.equal(openTeam(b.root).read().roles[0]?.provider,"codex");
  assert.equal((await (await fetch(url+"?project=1")).json()).roles[0].provider,"codex");
});
