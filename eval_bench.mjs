import vm from "node:vm";import fs from "node:fs";import assert from "node:assert/strict";
const read=p=>fs.readFileSync(new URL(p.split('?')[0],import.meta.url),'utf8');
const code=read('bench.html').split('<script>')[1].split('</script>')[0];
const store={},els={},secret="fake-token-test";
const cfg={id:"1",model:"test-model",provider:"custom",mode:"proxy",key:secret,baseUrl:"https://example.invalid/v1"};
const timer=(f,t)=>setTimeout(f,Math.min(t,1));
class Worker{
 constructor(){
 const ctx=vm.createContext({location:{hash:""},navigator:{},fetch:async p=>Response.json(JSON.parse(read(p))),setTimeout:timer,clearTimeout,console,URL,URLSearchParams,AbortController,performance,Response,Blob,TextEncoder,TextDecoder,postMessage:data=>this.onmessage({data}),importScripts:(...files)=>files.forEach(p=>vm.runInContext(read(p),ctx))});
 ctx.self=ctx;vm.runInContext(read("bench-worker.js"),ctx);
 this.postMessage=data=>ctx.onmessage({data});
 }
 terminate(){}
}
const el=()=>({value:"",replaceChildren(){},append(){}});
const top={};let calls=0;
const ctx=vm.createContext({location:{search:""},URLSearchParams,top,self:top,Worker,console,document:{querySelector:el,getElementById:id=>els[id]??=el(),createElement:el},navigator:{locks:{request:(k,o,f)=>f(true)}},localStorage:{getItem:k=>k==='dengmi_llms'?JSON.stringify({currentId:'1',list:[cfg]}):store[k],setItem:(k,v)=>store[k]=v},setTimeout:timer,clearTimeout,AbortSignal,fetch:async(url,i)=>{
 calls++;
 const b=JSON.parse(i.body);
 assert.equal(url,"/api/llm");assert.equal(b.baseUrl,cfg.baseUrl);assert.equal(b.key,secret);assert.equal(b.stream,false);assert(!i.body.includes("仅本机判分"));
 return calls===1?new Response('error',{status:502}):Response.json({usage:{prompt_tokens:200,completion_tokens:100,total_tokens:300},choices:[{message:{content:'{"answer":"","steps":[],"methods":[],"notes":"未解"}'}}]})
}});
vm.runInContext(code,ctx);
const testRows=(prefix,n)=>Array.from({length:n},(_,i)=>prefix+i+"|打一字||仅本机判分").join("\n");
els.sheet.value=testRows("首测",10);
cfg.mode="direct";els.past.value="8";await els.start.onclick();assert.equal(calls,0);cfg.mode="proxy";await els.start.onclick();console.log(els.status.textContent);assert.equal(calls,1);
await els.start.onclick();console.log(els.status.textContent);assert.equal(calls,61);assert(!JSON.stringify(store).includes(secret));
assert.equal(JSON.parse(Object.values(store)[0]).rows.length,40);
console.log("PASS");
const paired=vm.createContext({...ctx,location:{search:"?stage=compare"}});
vm.runInContext(code,paired);
els.sheet.value=testRows("对照",5);
await els.start.onclick();console.log(els.status.textContent);assert.equal(calls,81);
const a=JSON.parse(Object.values(store)[1]);
assert.equal(a.rows.length,10);assert.equal(a.past,69);assert(a.calls[0].chars>a.calls[2].chars);
assert.equal(a.calls.filter(c=>c.mode==="next").length,10);
assert(!JSON.stringify(store).includes(secret));
assert.equal(a.calls.reduce((n,c)=>n+c.total,0),6000);
assert.equal(els.start.disabled,true);
console.log("Pair PASS",a.calls[0].chars,a.calls[2].chars);
