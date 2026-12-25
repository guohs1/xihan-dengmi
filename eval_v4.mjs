// Hermetic. Real character shards, synthetic operations, no external requests.
import assert from "node:assert/strict";
import fs from "node:fs";
import {ctx,L,getEl,mem,location,listeners,fetchStub} from "./eval_harness.mjs";
const {Hanzi:H,Adaptive:A,loadHanzi,loadExtra,Solver,Retriever,parseFinal}=L.v4;
const {map}=await loadHanzi(), extra=await loadExtra();
await L.load();
assert.ok(Object.keys(map).length>=16000);
const p=(face,cat="打一字",hint="")=>({face,cat,hint});
const answers=(q,rules=[])=>Array.from(H.solve(q,map,extra,rules),x=>x.answer);
const cases=[
  ["左日右月","明"],["上木下口","杏"],["木在上口在下","杏"],["上口下木","呆"],
  ["左又右又","双"],["两木并排","林"],["囗中有玉","国"],["日月相逢","明"],
  ["木的上面有口","呆"],["码去石","马"],["休去木再加本","体"],
  ["江去工换青","清"],["清去青换可","河"],["李去木","子"],
  ["左女右子","好"],["秋减禾","火"]
];
for (const [face,answer] of cases) {
  const rows=answers(p(face));
  assert.ok(rows.includes(answer),face+" expected "+answer+", got "+rows);
}
assert.equal(answers(p("左日右月","七画字")).length,0);
assert.equal(answers(p("左日右月","地名")).length,0);
assert.equal(answers(p("上木下口","字","谐音")).length,0);
assert.equal(answers(p("不明所以")).length,0);
const medical=p("柚子没货了，供货快不快","二字医疗用语","离合法");
assert.deepEqual(answers(medical),["黄体"]);
assert.equal(H.solve(medical,map,{}).length,0);
assert.equal(H.solve({...medical,face:"柚子没货了，供货快不快快"},map,extra).length,0);
console.log("OK: "+cases.length+" manual operation checks; 黄体 is dictionary-assisted, not a blind question.");

// Mechanical round trip only. Never report this as independent riddle accuracy.
let total=0, unique=0;
const inputs=new Set();
for(const [c,,ids,,strokes] of Object.values(map)) {
  if(!strokes || !/^[⿰⿱⿴]\p{Script=Han}{2}$/u.test(ids)) continue;
  const [op,x,y]=Array.from(ids);
  const face=op==="⿰"?"左"+x+"右"+y:op==="⿱"?"上"+x+"下"+y:x+"中有"+y;
  if(face.includes(c) || inputs.has(face)) continue;
  inputs.add(face);
  const result=answers(p(face,strokes+"笔字"));
  assert.ok(result.includes(c),face+" should contain "+c);
  if(result.length===1) unique++;
  if(++total===200) break;
}
assert.equal(total,200);
console.log("OK: "+total+" generated IDS round trips; "+unique+" single-candidate results.");

const label=(face,answer)=>({...p(face),feedbackVersion:4,source:"local",verdict:"wrong",corrected:answer});
const one=label("左水右工","江"),two=label("左水右可","河"),three=p("左水右青");
const derive=(log,enabled=true,q=three)=>A.derive({log,enabled},map,q);
assert.equal(answers(three).length,0);
assert.equal(derive([one,one]).filter(x=>x.active).length,0);
assert.equal(derive([one,{...two,revised:true}]).filter(x=>x.active).length,0);
assert.equal(derive([one,two],false).length,0);
assert.equal(derive([one,two],true,p("水在左工在右")).filter(x=>x.active).length,0);
const rules=derive([one,two]);
assert.ok(rules[0].active);
for(const [face,answer] of [["左水右青","清"],["左水右胡","湖"],["左水右木","沐"],["左水右王","汪"]]) {
  assert.ok(answers(p(face),rules).includes(answer));
}
assert.equal(answers(p("上水下青"),rules).includes("清"),false);
const conflict=label("左水右也","他");
assert.ok(derive([conflict,one,two]).some(r=>r.conflict));
assert.equal(answers(three,derive([conflict,one,two])).length,0);
assert.ok(answers(three,derive([label("左水右也","池"),conflict,one,two])).includes("清"));
console.log("OK: two labels transfer to four different answers, with holdout, conflict, reversal and disable checks.");

// Form flow without any model credentials.
location.hash="#/solve";listeners.hashchange[0]();
const wait=async f=>{for(let i=0;i<100;i++){if(f())return;await new Promise(r=>setTimeout(r,5));}throw Error(getEl("solveOut").innerHTML.slice(0,180));};
async function submit(face) {
  getEl("face").value=face;getEl("cat").value="打一字";getEl("hint").value="";
  getEl("solveForm").onsubmit({preventDefault(){}});
  await wait(()=>getEl("solveOut").innerHTML.includes("本机试解"));
}
for(const row of [one,two]) {
  await submit(row.face);
  getEl("teachAnswer").value=row.corrected;getEl("teachLocal").onclick();
  assert.match(getEl("teachStatus").textContent,/已记录/);
}
await submit(three.face);
assert.match(getEl("solveOut").innerHTML,/已用迁移规律/);
const backup=L.backup();
assert.equal(backup.log.length,2);
assert.doesNotMatch(JSON.stringify(backup),/api_key|Bearer|sk-/i);
location.hash="#/learn";listeners.hashchange[0]();
assert.match(getEl("app").innerHTML,/可迁移/);
L.restore(backup,"replace");
assert.equal(A.derive(L.local(),map).length,0);
console.log("OK: no-key form, persistence, learning dashboard and untrusted backup isolation.");

// Exercise the real transport, prompt builder and solver. Never contact a vendor.
ctx.setTimeout=(f,ms)=>setTimeout(f,Math.min(ms,1));
ctx.AbortController=ctx.window.AbortController=AbortController;
const cfg={baseUrl:"https://invalid.example",key:"fake-only",provider:"custom",model:"offline"};
const calls=[];
let replies=[];
ctx.fetch=async (url,init)=>{
  if (!init?.body) return fetchStub(url);
  assert.match(url,/invalid\.example/);
  calls.push(JSON.parse(init.body));
  assert.ok(replies.length,"unexpected request");
  const next=replies.shift();
  if(typeof next==="object")return Response.json({choices:[next]});
  return Response.json({choices:[{message:{content:next}}]});
};
const q=p("左日右月");
const reply=(answer,segment=q.face)=>JSON.stringify({answer,methods:["拼合"],steps:[{segment,detail:"左右拼合"}],
  reassembly:"左右对应",check:"字数符合",confidence:"高",usedIds:["r1"]});
const good=reply("明"), bad=reply("甲乙");
const context={extra,sims:[{face:q.face,cat:q.cat,answer:"泄漏",score:120,explain:"同题不得进入",learned:true}],
  recs:[],signals:[],corr:[]};
const baseOpts={cfg,p:q,ctx:context,local:()=>H.solve(q,map,extra)};
async function run(list,opts={}) {
  replies=list.slice();calls.length=0;
  const out=await Solver.run({...baseOpts,...opts});
  assert.equal(out.trace.requests,calls.length);
  assert.ok(calls.length<=out.trace.limit);
  assert.doesNotMatch(JSON.stringify(calls),/泄漏|同题不得进入|fake-only/);
  return out;
}
const noAid=()=>{throw Error("assistance should be lazy")};
for(const mode of ["pure","solo","glyph","auto"]) {
  const out=await run([good],{mode,local:noAid});
  assert.equal(out.result.answer,"明");
  assert.equal(out.trace.requests,1);
  assert.equal(out.selected.length,0);
  assert.doesNotMatch(JSON.stringify(calls),/本机候选|字形计算|已审核规律|明/);
}
for (const mode of ["pure","solo"]) {
  const out=await run([bad],{mode,deep:true,local:noAid});
  assert.equal(out.result.decision,"unresolved"); assert.equal(calls.length,1);
}
let r=await run([bad,good]);
assert.equal(r.result.answer,"明");
assert.match(JSON.stringify(calls[1]),/字形计算/);
assert.equal((await run(["not json",good])).result.answer,"明");
assert.equal((await run(["",bad,good])).trace.requests,2);
assert.equal((await run(["",bad,good],{deep:true})).trace.requests,3);
assert.equal((await run([good,bad],{deep:true})).result.answer,"明");
r=await run([good,reply("朋")],{deep:true});
assert.equal(r.result.answer,"明");
assert.equal(L.think.load()[0].requestCount,2);
assert.ok(L.think.isPending(L.think.load()[0]));
assert.equal(parseFinal(reply("朋"),{...q,requireSteps:true}).decision,"tentative");
r=await run([reply("明","春风"),reply("朋","春风")],{deep:true,p:p("春风"),local:[]});
assert.equal(r.result.decision,"tentative");assert.match(r.warning,/冲突/);
// A transport retry must not consume the assisted round on truncated/empty answers.
const lengthStop={finish_reason:"length",message:{content:"{",reasoning_content:"not-a-final-answer"}};
for(const truncated of [lengthStop,{finish_reason:"stop",message:{content:""}}]){
  for(const mode of ["auto","glyph"]){
    const repaired=await run([truncated,good],{mode,onDelta:()=>{}});
    assert.equal(repaired.result.answer,"明");
    assert.equal(repaired.trace.first,"");
    assert.equal(repaired.trace.requests,2);
    assert.equal(calls[0].stream,true);
    assert.equal(calls[1].stream,false);
    assert.doesNotMatch(JSON.stringify(calls[0]),/本机候选/);
    assert.match(JSON.stringify(calls[1]),/本机候选/);
    assert.doesNotMatch(JSON.stringify(calls[1]),/not-a-final-answer/);
  }
}
await assert.rejects(run([lengthStop,lengthStop],{mode:"auto"}),e=>e.code==="OUTPUT_LIMIT");
assert.equal(calls.length,2);
await run([lengthStop,good],{mode:"pure"});
assert.equal(calls.length,2);
assert.doesNotMatch(JSON.stringify(calls),/本机候选|字形计算/);
const abort=new AbortController();
abort.abort();
await assert.rejects(run([good],{signal:abort.signal}),/取消/);
assert.equal(calls.length,0);
const rule={state:"active",id:"r1",face:"左山右水",cat:q.cat,rule:"分别检查左右字料",hint:"方位法"};
const state=L.local();state.reflections=[rule];L.save(state);
const tagged={...q,hint:"方位法"};
assert.equal((await run([bad,good],{p:tagged})).selected.length,1);
assert.match(JSON.stringify(calls[1]),/分别检查左右字料/);
assert.equal((await run([bad,good],{p:tagged,mode:"glyph"})).selected.length,0);
state.enabled=false;L.save(state);
assert.equal((await run([bad,good],{p:tagged})).selected.length,0);
assert.doesNotMatch(JSON.stringify(calls),/分别检查左右字料/);
state.enabled=true;state.log=["甲","乙"].map(face=>({face,verdict:"wrong",usedIds:["r1"]}));L.save(state);
assert.equal((await run([bad,good],{p:tagged})).selected.length,0);
const pair={source:"ai",feedbackVersion:4,face:"甲",answer:"明",trace:{first:"朋"},verdict:"right"};
const report=A.report([pair,{...pair,known:true,face:"乙"},{...pair,revised:true,face:"丙"},
  {...pair,face:"丁",verdict:"wrong",corrected:"朋"}]);
assert.equal(report.n,2);assert.equal(report.won,1);assert.equal(report.lost,1);
console.log("OK: 4 solver modes, material provenance, conflicting answers, bounded retries, cancellation, paired scoring.");

// Cached asset references must match the same source paths as the HTML and Node harness.
const read=f=>fs.readFileSync(new URL(f,import.meta.url),"utf8");
const sw=read("sw.js"), page=read("index.html");
for (const [,path] of page.matchAll(/<script src="([^"]+)"/g)) {
  assert.ok(sw.includes('"./'+path+'"'),path+" not precached");
  assert.ok(read(path.split("?")[0]).length>0);
}
for(const pageName of ["methods","bank","settings","help","think","learn","ai","solve",""]) {
  location.hash="#/"+pageName;listeners.hashchange[0]();
  assert.ok(getEl("app").innerHTML.length>25);
}
console.log("OK: cached assets, all top-level route handlers.");
