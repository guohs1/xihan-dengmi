import vm from "node:vm";import fs from "node:fs";import assert from "node:assert/strict";
import {webcrypto as crypto,createHash} from "node:crypto";
const read=p=>fs.readFileSync(new URL(p.split('?')[0],import.meta.url),'utf8');
const code=read('bench.html').split('<script>')[1].split('</script>')[0];
const store={},els={},secret="fake-token-test";
const cfg={id:"1",model:"test-model",provider:"custom",mode:"proxy",key:secret,baseUrl:"https://example.invalid/v1"};
const timer=(f,t)=>setTimeout(f,Math.min(t,1));
class Worker{
 constructor(){
 const ctx=vm.createContext({crypto,location:{hash:""},navigator:{},fetch:async p=>Response.json(JSON.parse(read(p))),setTimeout:timer,clearTimeout,console,URL,URLSearchParams,AbortController,performance,Response,Blob,TextEncoder,TextDecoder,postMessage:data=>this.onmessage({data}),importScripts:(...files)=>files.forEach(p=>vm.runInContext(read(p),ctx))});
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


const hash=s=>createHash("sha256").update(s).digest("hex");
const x={face:"测试甲",cat:"打一字",hint:"",group:"字谜",answer:"仅本机判分",id:"demo",origin:"公开题"};
const lock={[hash(x.face)]:hash(JSON.stringify([x.face,x.cat,x.hint,x.answer,x.group,x.id,x.origin]))};
const pastCalls=calls;
let privatePath=process.argv.indexOf("--verify-sheet");
const trial=vm.createContext({...ctx,crypto,TextEncoder,location:{search:"?stage=gold"},fetch:async(url,init)=>{
 if(url==="learn/holdout.json")return Response.json(privatePath>=0?JSON.parse(read(url)):lock);
 if(url.startsWith("data/"))return Response.json(JSON.parse(read(url)));
 assert(!init.body.includes(x.answer));
 return ctx.fetch(url,init);
}});
vm.runInContext(code,trial);
if(privatePath>=0){
 els.sheet.value=fs.readFileSync(process.argv[privatePath+1],"utf8");
 const filtered=await vm.runInContext("parseGold()",trial);
 console.log("verified eligible",filtered.length);
 assert(filtered.length===150&&filtered.every(q=>["刊载","公开题"].includes(q[6]))&&new Set(filtered.map(q=>q[4])).size===5);
 privatePath=-1;
}
els.sheet.value=JSON.stringify({schema:"dengmi-holdout-1",items:[{...x,answer:"篡改"}]});
await assert.rejects(vm.runInContext("parseGold()",trial));
els.sheet.value=JSON.stringify({schema:"dengmi-holdout-1",items:[x]});
await els.start.onclick();
assert.equal(calls-pastCalls,4,els.status.textContent);
const run=JSON.parse(store.dengmi_proxy_bench_v1_gold);
assert.equal(run.past,89);
assert.equal(run.rows.length,2);
assert.equal(run.rows[0].layers.length,0);
assert(!JSON.stringify(store).includes(secret));
Object.assign(run.rows[0],{ok:true,first:x.answer,analysisOK:true});
run.list.push(["乙","字","","乙","字谜","second","规则校验"]);
run.rows.push({...run.rows[0],i:1});
const report=trial.pairedReport(run);
assert.equal(report.整体[0].首答率,100);
assert.equal(report.整体[0].正解且解析结构通过率,100);
assert.equal(report.整体[0].平均请求数,2);
assert.equal(report.整体[0].总Token,600);
assert.equal(report.配对数,1);
assert.equal(report.新增错题[0],x.id);
run.calls[0].total=null;
assert.equal(trial.pairedReport(run).整体[0].总Token,null);
console.log("PASS paired controls, hashes, request budget, regressions, independent scoring");
