// Offline checks. Real v4.1 engine, synthetic model responses, no live endpoint.
import assert from "node:assert/strict";
import {L,ctx,fetchStub} from "./eval_harness.mjs";
const {Evidence:E,loadHanzi,loadExtra,Hanzi:H,Adaptive:A,Retriever,Prompt,Solver,parseFinal}=L.v4;
const {map}=await loadHanzi(), extra=await loadExtra();
await L.load();
const puzzle=(face,cat="打一字",hint="离合法")=>({face,cat,hint});
const make=(p,answer,detail,confidence="存疑")=>({answer,steps:[{segment:p.face,detail}],
  methods:["离合"],reassembly:detail,check:"已核对谜目",confidence});
const cases=[
  ["码去石池去氵左右","驰"],["李去子和去禾上下","杏"],["晴去青朋去月左右","明"],
  ["休去亻村去寸左右","林"],["吐去土李去子上下","呆"],["妈去马孙去小左右","好"]
];
for(const [face,answer] of cases){
  const p=puzzle(face);
  assert.equal(H.solve(p,map,extra)[0].answer,answer);
  assert.ok(E.inspect(make(p,answer,"依次去掉指定部件"),p).facts.length);
  assert.ok(E.inspect(make(p,"河","任意组合"),p).types.includes("layout"));
}
assert.equal(H.solve(puzzle("李去子和去禾"),map,extra).length,2);
assert.equal(H.solve(puzzle("李去子和去禾","打一字","谐音"),map,extra).length,0);
const med=puzzle("柚子没货了，供货快不快","二字医疗用语");
const poor=make(med,"休克","“由”去中竖成“古”，“子”去一横成“儿”，“共”暂作弃件。","高");
const solid=make(med,"黄体","没货与货抵消，不快与快抵消，子去了得一；柚、供拆取，亻木一合体，共中嵌由为黄");
const weak=make(med,"感冒","没货去货，不快去快，余件未能核实");
const invalid=E.inspect(poor,med);
assert(invalid.blocked);
assert.match(invalid.issues.join("/"),/笔画数不守恒/);
assert.match(invalid.issues.join("/"),/余「了」/);
assert(invalid.types.includes("unused"));
assert(L.v4.solveIssues(poor,med).length>=3);
assert.equal(E.inspect(solid,med).facts.length,1);
assert(!E.inspect(solid,{...med,face:med.face+"快"}).facts.length);
assert(E.inspect(make(med,"血压","额外借用一点"),med).types.includes("extra"));
assert(E.inspect(make(puzzle("左日右月"),"明","明的左边是月"),puzzle("左日右月")).types.includes("layout"));
assert(E.inspect(make(puzzle("双木成林"),"林","明去日得木"),puzzle("双木成林")).blocked);
assert(!E.inspect(poor,{...med,hint:"谐音法"}).issues.length);
assert(!E.inspect(make(med,"黄体","不能用由去中竖成古"),med).blocked);
// An unrelated two-character inventory without any dictionary.
const alternate=puzzle("杳没茶口茶","二字词");
assert(E.inspect(make(alternate,"杏日","去茶再组合"),alternate).facts.length);
assert(!E.inspect(make(alternate,"杏月","去茶再组合"),alternate).facts.length);
const label=puzzle("上禾下日","9画字","");
const summary=make(label,"香","上下合并","高");
summary.steps.push({segment:"合形",detail:"禾在日上"});
assert.equal(parseFinal(JSON.stringify(summary),{...label,requireSteps:true}).decision,"proposed");

let queue=[],calls=[];
ctx.setTimeout=(f,ms)=>setTimeout(f,Math.min(1,ms));
ctx.AbortController=ctx.window.AbortController=AbortController;
ctx.fetch=async(url,init)=>{
  if(!init?.body)return fetchStub(url);
  assert.equal(url,"/api/llm");
  calls.push(JSON.parse(init.body));
  const reply=queue.shift();assert(reply,"unexpected extra call");
  const chunk={choices:[{delta:{content:JSON.stringify(reply)},finish_reason:"stop"}]};
  return new Response("data: "+JSON.stringify(chunk)+"\n\ndata: "+
    JSON.stringify({choices:[],usage:{prompt_tokens:123,completion_tokens:45,total_tokens:168}})+
    "\n\ndata: [DONE]\n\n",{headers:{"Content-Type":"text/event-stream"}});
};
async function run(p,replies,opts={}){
  calls=[];queue=replies.slice();
  const result=await Solver.run({p,cfg:{provider:"custom",mode:"proxy",key:"test-only",model:"test",baseUrl:"https://example.invalid/v1"},
    local:()=>H.solve(p,map,extra),ctx:{extra},onDelta:()=>{},...opts});
  assert.equal(result.trace.tokens,calls.length*168);
  assert.doesNotMatch(JSON.stringify(calls[0].messages),/本机候选|黄体|休克|已确认错例/);
  assert(!JSON.stringify(result.trace).includes("test-only"));
  assert.equal(queue.length,0);
  return result;
}
for(const [a,b] of [[weak,solid],[solid,weak],[poor,solid],[solid,poor]]){
  const output=await run(med,[a,b],{deep:true});
  assert.equal(output.result.answer,solid.answer);
  assert.equal(output.trace.chosen,a===solid?1:2);
  assert.equal(output.trace.attempts[1].submitted.answer,b.answer);
  const record=L.think.load()[0];
  const md=L.think.recordMD(record);
  assert.match(md,/分轮作答与取舍/);assert.match(md,/总 Token 336/);
  assert(md.includes(a.answer)&&md.includes(b.answer));
  assert(!md.includes("test-only"));
}
const blocked=await run(med,[poor,poor]);
assert.equal(blocked.result.answer,"");
assert.equal(blocked.trace.chosen,null);
assert.equal((await run(med,[solid])).trace.requests,1);
const ambiguous=puzzle("李去子和去禾");
for(const pair of [["杏","呆"],["呆","杏"]]){
  const r=await run(ambiguous,pair.map(a=>make(ambiguous,a,"按次序去字再合")));
  assert.equal(r.result.answer,"");
  assert.equal(r.result.alternatives.length,2);
  assert.equal(r.trace.chosen,null);
}
const labelRow=(face,corrected)=>({source:"ai",feedbackVersion:4,face,verdict:"wrong",answer:"甲",corrected,errorTypes:["invalid"]});
const st={log:[labelRow("错例一","乙"),labelRow("错例二","丙")],enabled:true,items:[],reflections:[]};
assert.equal(A.safeguards(st,med).length,1);
assert.equal(A.safeguards(st,{face:"错例一"}).length,0);
for(const excluded of [{revised:true},{conflict:true},{known:true},{feedbackVersion:0},{verdict:"right"},{corrected:"乙"}]){
  assert.equal(A.safeguards({...st,log:[st.log[0],{...st.log[1],...excluded}]},med).length,0);
}
L.save(st);
const hints=mode=>Retriever.assistance(med,{extra},[],mode).blocks.map(b=>b.label);
assert(hints("auto").includes("已确认错例归纳"));assert(!hints("glyph").includes("已确认错例归纳"));
L.save({...st,enabled:false});
assert(!hints("auto").includes("已确认错例归纳"));
assert(Prompt.messages(med,"auto").every(m=>!m.content.includes("黄体")));
console.log("PASS v4.1: double subtraction, evidence checks, order independence, conflicts, early stop, proxy SSE usage, export and reversible feedback.");
