// Offline regression checks. Never use user data, accounts or a live provider.
import assert from 'node:assert/strict';
import {ctx,L,mem,getEl,location,listeners,fetchStub} from './eval_harness.mjs';
const C=ctx.window.DengmiCoach;
const cfg={provider:'custom',model:'fake',baseUrl:'https://invalid.example',key:'offline'};
const p={face:'柚子没货了，供货快不快',cat:'二字医疗用语',hint:'离合法'};
const opts={...p,requireSteps:true,think:{kind:'智能作答',...p}};
const correct={answer:'黄体',methods:['离合法'],steps:[{segment:p.face,detail:'去货、快，子去了，余一'}],
  reassembly:'共中嵌由；木加一与亻合',check:'二字医疗用语'};
const bad={...correct,answer:'缺货',answerOrigin:'user_key',reassembly:'无法拼回',confidence:'存疑'};
ctx.AbortController=ctx.window.AbortController=AbortController;
const req=[];
let replies=[];
ctx.setTimeout=(fn,ms)=>setTimeout(fn,Math.min(2,ms));
ctx.fetch=async (url,init)=>{
  if(!init?.body) return fetchStub(url);
  req.push(JSON.parse(init.body));
  const reply=replies.shift();
  assert.ok(reply,'unexpected model request');
  if(reply instanceof Response) return reply;
  return Response.json({choices:[{message:{content:typeof reply==='string'?reply:JSON.stringify(reply),reasoning_content:JSON.stringify(bad)}}]});
};
const ask=(o=opts)=>L.think.callJSON(cfg,[],3000,null,o);
assert.equal(C.parse("缺货不是医疗用语"),null);
assert.equal(C.parse('{"answer":"甲"} {"answer":"乙"}'),null);
assert.equal(C.parse('<think>{"answer":"干扰"}</think>{"answer":"乙"}').answer,'乙');
assert.equal(C.parse('\x60\x60\x60json\n{"answer":"甲"}\n\x60\x60\x60').answer,'甲');
replies=[bad];
const rejected=await ask();
assert.equal(rejected.decision,'unresolved');
assert.equal(rejected.answer,'');
assert.equal(rejected.answerOrigin,undefined);
assert.equal(req.length,1);
replies=['缺货不是医疗用语'];
await assert.rejects(ask(),/JSON/);
// Empty content may switch to non-stream once.
replies=[Response.json({choices:[{message:{content:'',reasoning_content:JSON.stringify(correct)}}]}),correct];
assert.equal((await ask()).answer,'黄体');
replies=[Response.json({choices:[{message:{content:'',reasoning_content:'x'}}]}),Response.json({choices:[{message:{content:'',reasoning_content:'x'}}]})];
await assert.rejects(ask(),/正文|未返回/);
replies=[bad,correct];
assert.equal((await ask({...opts,budget:3})).answer,'黄体');
assert.ok(req.every(x=>!JSON.stringify(x).includes('不得更改')));
replies=[{answer:'候选'}];
assert.equal((await ask()).decision,'tentative');
replies=[{...correct,answer:'甲'}];
assert.equal((await ask()).decision,'unresolved');
const sse=t=>new Response('data: '+JSON.stringify({choices:[{delta:t}]})+'\n\ndata: [DONE]\n\n',
  {headers:{'Content-Type':'text/event-stream'}});
const stream=()=>L.think.callJSON(cfg,[],3000,()=>{},opts);
replies=[sse({reasoning_content:JSON.stringify(correct)}),sse({reasoning_content:'x'})];
await assert.rejects(stream(),/没有|未返回/);
replies=[sse({reasoning_content:JSON.stringify(bad),content:JSON.stringify(correct)})];
assert.equal((await stream()).answer,'黄体');
const start=req.length;
replies=Array.from({length:3},()=>Response.json({error:{message:"限流"}},{status:429}));
await assert.rejects(ask({...opts,budget:3}),/限流/);
assert.equal(req.length-start,3);
const aborted=new AbortController();
aborted.abort();
await assert.rejects(ask({...opts,signal:aborted.signal}),/取消/);
assert.equal(req.length-start,3);
const requestFn=ctx.fetch;
const stop=new AbortController();
let dispatched=0;
ctx.fetch=(_,init)=>new Promise((resolve,reject)=>{
  dispatched++;
  init.signal.addEventListener("abort",()=>reject(new DOMException("stop","AbortError")));
  stop.abort();
});
await assert.rejects(ask({...opts,signal:stop.signal,budget:3}),/取消/);
assert.equal(dispatched,1);
ctx.fetch=requestFn;
const words=['供氧','贫血','黄体','休克','抗体'];
assert.ok(!C.hints(p,{},[]).includes('黄体'));
assert.ok(C.hints(p,{},[],(await L.v4.loadExtra()).dicts).includes('黄体'));
const plan=C.plans(p.face,{}).find(x=>C.lookup(x,words,{}).includes('黄体'));
assert.ok(plan);
assert.equal(C.lookup({left:plan.left.filter(x=>x!=='一')},words,{}).length,0);
assert.equal(C.lookup({left:[...plan.left,'一']},words,{}).length,0);
assert.equal(C.plans('林中两木',{}).length,0);
assert.deepEqual([...C.missing('甲甲乙','甲乙')],['甲']);
assert.ok(C.lookup({left:['日','月','木','目']},['明相','相位'],{}).includes('明相'));
const r=L.reflect;
const rule={...p,correctAnswer:'黄体',modelKey:'demo',rule:'遇重复字先试跨句消去',strategy:'核对余料'};
const next=['明子没茶了，木茶好不好','二字名词','离合法'];
const first=r.save({...rule});
assert.equal(r.save({...rule}).id,first.id);
assert.equal(r.relevant(...next).length,0);
assert.equal(r.review(first.id,true,'',''),false);
assert.equal(r.review(first.id,true,'异底例，甲','反例，乙'),true);
assert.equal(r.relevant(p.face,p.cat,p.hint).length,0);
assert.equal(r.relevant(...next)[0].id,first.id);
const st=L.local();
st.enabled=false;L.save(st);
assert.equal(r.ctx(...next),'');
st.enabled=true;L.save(st);
const second=r.save({...rule,face:'果子没糖了，卖糖甜不甜',rule:'否定词也可取普通义'});
r.review(second.id,true,'不同例','反例');
const votes=[{face:'A',usedIds:[second.id],verdict:'right'},
  {face:'A',usedIds:[second.id],verdict:'right'},
  {face:'B',usedIds:[first.id],verdict:'wrong'}];
assert.equal(C.stats(votes,second.id).right,1);
assert.equal(C.stats([{...votes[0],revised:true}],second.id).right,0);
const before=L.local();before.log=votes;L.save(before);
assert.equal(r.relevant(...next)[0].id,second.id);
assert.equal(r.review(second.id,false),true);
assert.equal(r.relevant(...next)[0].id,first.id);
location.hash='#/learn';listeners.hashchange[0]();
assert.ok(getEl('app').innerHTML.includes('已启用'));
assert.ok(getEl('app').innerHTML.includes('已停用'));
assert.ok(mem.dengmi_learn);
console.log('OK: output separation, request limits, review, transfer, reranking, revocation, learning view.');

// Exercise the real form, prompt assembly, storage and review with isolated fake shards.
mem.dengmi_llms=JSON.stringify({currentId:'test',list:[{...cfg,id:'test'}]});
const serve=ctx.fetch;
ctx.fetch=(url,init)=>/^data\/(riddles|hanzi|xiehouyu)-/.test(url)?
  Promise.resolve(Response.json({items:[]})):serve(url,init);
const waitFor=async fn=>{
  for(let i=0;i<60;i++) { if(fn())return; await new Promise(done=>setTimeout(done,4)); }
  throw Error("UI timeout "+getEl('solveOut').innerHTML.slice(0,100)+" "+getEl('aiSolveOut').innerHTML.slice(0,130));
};
location.hash='#/solve';
listeners.hashchange[0]();
getEl('face').value=p.face;
getEl('cat').value=p.cat;
getEl('hint').value=p.hint;
getEl('solveForm').onsubmit({preventDefault(){}});
await waitFor(()=>getEl('aiSolveBtn').onclick);
replies=[correct];
getEl('aiSolveBtn').onclick();
await waitFor(()=>getEl('verdictOk').onclick);
assert.ok(getEl('aiSolveOut').innerHTML.includes('推断：黄体'));
assert.ok(!req.at(-1).messages.at(-1).content.includes('字形计算')); // 独立分析通过核验，不注入辅助
assert.ok(req.at(-1).messages.reduce((a,m)=>a+m.content.length,0) <= 700); // 普通题提示词预算
getEl('verdictOk').onclick();
assert.ok(L.local().items.some(x=>x.answer==='黄体'));
const attempt=L.think.load()[0];
const derived='反推解释尚待验证';
replies=[{rule:'先检查同形材料份数',strategy:'先点数',derivedExplain:derived}];
const review=await L.reflect.run({cfg,p,ans:'黄体',wrongAnswer:'候选',thinkId:attempt.id});
assert.equal(review.saved.state,'pending');
assert.ok(!r.ctx(...next).includes(review.saved.rule));
assert.ok(L.think.recordMD(L.think.load().find(x=>x.id===attempt.id)).includes('模型按正解反推'));
assert.ok(!L.local().items.some(x=>x.explain===derived));
console.log('OK: solve form, material hints, user confirmation, pending reflection and provenance.');

// Regression: a compatibility gateway sends an empty delta plus a final message.
const frames=(...events)=>new Response(events.map(e=>"data: "+JSON.stringify(e)+"\r\n\r\n").join("")+"data: [DONE]\r\n\r\n",
  {headers:{"Content-Type":"text/event-stream"}});
const empty=()=>frames({choices:[{delta:{role:"assistant"}}]}, {choices:[{delta:{},finish_reason:"stop"}]});
let beforeStream=req.length;
replies=[frames({choices:[{delta:{},message:{content:JSON.stringify(correct)}}]})];
assert.equal((await stream()).answer,"黄体");
assert.equal(req.length-beforeStream,1);
replies=[frames({choices:[{delta:{content:JSON.stringify(correct)}}]},
  {choices:[{delta:{},message:{content:JSON.stringify(correct)},finish_reason:"stop"}]})];
assert.equal((await stream()).answer,"黄体");
replies=[empty(),correct];
assert.equal((await stream()).answer,"黄体");
assert.deepEqual(req.slice(-2).map(x=>x.stream),[true,false]);
assert.equal(req.at(-1).max_tokens,3000);
replies=[sse({content:"   ",reasoning_content:JSON.stringify(bad)}),correct];
assert.equal((await stream()).answer,"黄体");
replies=[frames({choices:[{delta:{reasoning_content:"x"},finish_reason:"length"}]}),correct];
assert.equal((await stream()).answer,"黄体");
assert.ok(req.at(-1).max_tokens>3000);
assert.equal(req.at(-1).stream,false);
replies=[frames({choices:[{delta:{},finish_reason:"content_filter"}]})];
await assert.rejects(stream(),/过滤/);
assert.equal(replies.length,0);
replies=[empty(),Response.json({choices:[{message:{content:"",reasoning_content:JSON.stringify(correct)}}]})];
await assert.rejects(stream(),/未返回.*正文/);
assert.equal(L.think.load()[0].requestCount,2);
const proxyCfg={...cfg,mode:"proxy",model:"deepseek-v4.1-flash-1214"};
replies=[empty(),correct];
assert.equal((await L.think.callJSON(proxyCfg,[],8000,()=>{},opts)).answer,"黄体");
assert.deepEqual(req.slice(-2).map(x=>x.stream),[true,false]);
assert.equal(req.at(-1).model,proxyCfg.model);
replies=[bad,empty(),correct];
assert.equal((await L.think.callJSON(proxyCfg,[],8000,()=>{},{...opts,budget:3})).answer,"黄体");
assert.equal(L.think.load()[0].requestCount,3);
console.log("OK: empty SSE, mixed message/delta, snapshot, reasoning isolation, filter, direct/proxy and budget.");

const savedCount=L.local().items.length, failuresBefore=req.length;
replies=[empty(),Response.json({choices:[{message:{content:null}}]})];
getEl('deepSolve').checked=false;
getEl('aiSolveBtn').onclick();
await waitFor(()=>!getEl('aiSolveBtn').disabled);
assert.match(getEl('aiSolveOut').innerHTML,/我的题库 · 同面同目记录.*黄体/s);
assert.doesNotMatch(getEl('aiSolveOut').innerHTML,/检查 Base URL|id="verdictOk"/);
assert.equal(req.length-failuresBefore,2);
assert.equal(L.local().items.length,savedCount);
const swOff=L.local();
swOff.enabled=false;
L.save(swOff);
replies=[empty(),empty()];
getEl('aiSolveBtn').onclick();
await waitFor(()=>!getEl('aiSolveBtn').disabled);
assert.doesNotMatch(getEl('aiSolveOut').innerHTML,/同面同目记录|黄体/);
const asEvent=JSON.stringify({choices:[{delta:{content:JSON.stringify(correct)}}]});
const bytes=new TextEncoder().encode('data: '+asEvent);
replies=[new Response(new ReadableStream({start(ctrl){
  for(const b of bytes) ctrl.enqueue(Uint8Array.of(b));
  ctrl.close();
}}),{headers:{"Content-Type":"text/event-stream"}})];
assert.equal((await stream()).answer,"黄体");
const initial=req.length;
replies=[frames({choices:[{delta:{content:"{"},finish_reason:"length"}]}),correct];
assert.equal((await stream()).answer,'黄体');
assert.equal(req.length-initial,2);
assert.equal(req.at(-1).stream,false);
console.log('OK: personal record fallback, learning off, split UTF-8, partial-length recovery.');
