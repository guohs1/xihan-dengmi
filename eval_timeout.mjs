// Offline only: isolated browser and Worker scripts with in-memory responses and timers.
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
const read=p=>fs.readFileSync(new URL(p,import.meta.url),"utf8");
const ticks=new Set();
const schedule=(f,ms)=>{const t={f,ms};ticks.add(t);return t};
const clear=t=>ticks.delete(t);
const settle=()=>new Promise(resolve=>setImmediate(resolve));
async function fire(ms){
  await settle();
  const t=[...ticks].find(t=>t.ms===ms);
  assert(t,"expected timer "+ms);
  t.f();await settle();
}
let requests=0,turns=0,upstream,wire,answer;
const env=vm.createContext({AbortController,Response,TransformStream,TextEncoder,TextDecoder,URL,
  setTimeout:schedule,setInterval:schedule,clearTimeout:clear,clearInterval:clear,
  fetch:(url,init)=>{
    requests++;
    assert.equal(url,"https://example.invalid/v1/chat/completions");
    assert.equal(init.redirect,"manual");
    assert(!("relay" in JSON.parse(init.body)));
    return upstream(init.signal);
  }});
vm.runInContext(read("functions/api/llm.js").replaceAll("export async function","async function"),env);
const cfg={mode:"proxy",provider:"custom",baseUrl:"https://example.invalid/v1",key:"dummy",model:"offline"};
const site=vm.createContext({window:{AbortController},AbortController,TextDecoder,
  setTimeout:(fn,ms)=>ms>=90000?schedule(fn,ms):setTimeout(fn,0),
  clearTimeout:clear,
  fetch:async(url,{body,signal})=>{
    turns++;
    assert.equal(url,"/api/llm");
    const data=JSON.parse(body);
    assert.equal(data.relay,"sse-v1");
    wire=data;
    if(answer)return answer();
    return env.onRequestPost({request:{headers:new Headers(),signal,json:async()=>data}});
  }});
vm.runInContext(read("core/model.js"),site);
const api=site.window.DengmiCore.model({thinkNote(){},Coach:{parse(){return true}}});
const solve=(signal,delta=()=>{})=>api.callLLM({...cfg,_budget:{left:3},_signal:signal},[{role:"user",content:"测试"}],128,delta);
const html=()=>new Response("<!DOCTYPE html><html>Gateway Timeout</html>",{status:504,headers:{"content-type":"text/html"}});
const fails=(msg)=>err=>err.code==="TIMEOUT"&&err.status===504&&msg.test(err.message)&&!/<|JSON/.test(err.message);
answer=html;
await assert.rejects(solve(),fails(/网关超时/));
assert.equal(turns,1);
answer=null;
upstream=html;
await assert.rejects(solve(),fails(/上游网关超时/));
assert.equal(turns,2);assert.equal(requests,1);
const wait=signal=>new Promise((_,reject)=>signal.addEventListener("abort",()=>reject(Error("abort")),{once:true}));
upstream=wait;
let p=assert.rejects(solve(),fails(/响应头/));
async function ready(){
  for(let i=0;i<25&&!Array.from(ticks).some(t=>t.ms===10000);i++)
    await new Promise(resolve=>setTimeout(resolve,1));
  await settle();
}
await ready();await fire(10000);await fire(120000);await p;
assert.equal(requests,2);
let reply;
upstream=()=>new Promise(resolve=>{reply=resolve});
let pulses=0;
p=solve(undefined,()=>pulses++);
await ready();await fire(10000);
assert(pulses>=2);
reply(Response.json({choices:[{message:{content:"江"}}]}));
assert.equal(await p,"江");
let stream;
const sse=()=>new Response(new ReadableStream({start(controller){stream=controller}}),{headers:{"content-type":"text/event-stream"}});
upstream=sse;
const chunk=s=>new TextEncoder().encode(s);
p=solve();await ready();
const data=chunk('data: {"choices":[{"delta":{"content":"江"}}]}\n\n');
stream.enqueue(data.slice(0,-8));await fire(10000);
stream.enqueue(data.slice(-8));stream.enqueue(chunk("data: [DONE]\n\n"));
assert.equal(await p,"江");
p=assert.rejects(solve(),fails(/首个数据/));await ready();await fire(120000);await p;
p=assert.rejects(solve(),fails(/数据流/));await ready();
stream.enqueue(data);await fire(90000);await p;
p=assert.rejects(solve(),fails(/总时限/));await ready();await fire(240000);await p;
upstream=wait;
const ac=new AbortController();
p=assert.rejects(solve(ac.signal));await ready();ac.abort();await p;
await settle();
assert.equal(ticks.size,0);
assert.equal(requests,8);assert.equal(turns,9);
assert.equal(wire.stream,true);
console.log("PASS gateway HTML, single attempt, heartbeat, JSON, split SSE, phase deadlines and cancellation");
