// Pure logic only. The vm has no browser, process, module loader or network transport.
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
const read=name=>fs.readFileSync(new URL(name,import.meta.url),"utf8");
const space=vm.createContext({window:{}},{codeGeneration:{strings:false,wasm:false}});
assert.equal(vm.runInContext("typeof fetch",space),"undefined");
for(const name of ["coach.js","core/lexicon.js","core/knowledge.js","core/research.js","core/prompt.js","core/solver.js"])
  vm.runInContext(read(name),space,{filename:name});
const core=space.window.DengmiCore, Coach=space.window.DengmiCoach;
const norm=s=>String(s||"").replace(/[\s\p{P}]/gu,"");
const K=core.knowledge({Coach,norm}),Prompt=core.prompt({Knowledge:K});
const map={};
for(let i=0;i<9;i++)for(const row of JSON.parse(read("data/hanzi-0"+i+".json")).items)map[row[0]]=row;
const question={face:"江东作赋者",cat:"二字诗人",hint:""};
const sound={...question,face:"路基",hint:"谐音"};
const shape={...question,face:"阝击木几",hint:"离合"};
const term="陆机",kind="诗人",fakeID="Q1234567";
// Only load the statement filters; omit both request functions.
const worker=read("functions/api/knowledge.js");
const select=vm.runInContext(worker.slice(worker.indexOf("const topics"),worker.indexOf("const traffic"))+
  worker.slice(worker.indexOf("const qid"),worker.indexOf("const reply="))+
  worker.slice(worker.indexOf("function statements"),worker.indexOf("export async function"))+"\nselectWiki",space);
const claim=(id,cited=false)=>({rank:"normal",mainsnak:{snaktype:"value",datavalue:{value:{id}}},
  references:cited?[{snaks:{P248:[{datavalue:{value:{id:"Q300"}}}]}}]:[]});
const item=(id=fakeID,word=term)=>({id,labels:{zh:{value:word}},claims:{P31:[claim("Q5")],P106:[claim("Q49757",true)]}});
function verify(list){
  const items=Object.fromEntries(list.map(x=>[x.id,x]));
  return select(items,term,kind,Object.keys(items),false);
}
assert.equal(verify([item()]).state,"cited");
assert.equal(verify([item(),item("Q222")]).state,"ambiguous");
assert.equal(verify([item(fakeID,"不同人")]).state,"missing");
let t=item();
t.claims.P106[0].rank="deprecated";assert.equal(verify([t]).state,"missing");
t=item();t.claims.P31=[];assert.equal(verify([t]).state,"missing");
t=item();t.claims.P106=[claim("Q170790",true)];assert.equal(verify([t]).state,"missing");
t=item();t.claims.P106=[claim("Q49757")];assert.equal(verify([t]).state,"uncited");
let state,source,queries=[];
function reset(){state={enabled:true,items:[],log:[],reflections:[]};queries=[];source=verify([item()]);}
reset();
const R=core.research({Knowledge:K,Coach,norm,learnLocal:()=>structuredClone(state),save:s=>{state=structuredClone(s)},
  lookup:input=>{queries.push({...input});return source;}});
const check=(p=question,answer=term,need)=>R.check({p,answer,need,allowed:R.permission(p,"auto")});
assert.equal((await check()).state,"off");
R.toggle("onlineFacts",true);
for(const m of ["pure","solo","glyph"])assert.equal(R.permission(question,m),false);
for(const bad of ["错","带空 格","七个汉字超过了","提示词","a1","江东","待查",""]){
  await check(question,bad);
}
assert.equal(queries.length,0);
assert.equal((await check()).state,"cited");
assert.deepEqual(queries,[{kind,term}]);
assert.equal((await check()).state,"cached");assert.equal(queries.length,1);
assert.equal(R.matches(sound,map)[0].answer,term);
assert.equal(R.matches(shape,map)[0].answer,term);
assert.equal(R.matches({...shape,cat:"二字作家"},map).length,0);
assert.equal(R.matches({...shape,face:"阝击木"},map).length,0);
R.mute(kind,term);
assert.equal(R.matches(sound,map).length,0);
assert.equal((await check()).state,"disabled");
R.mute(kind,term);
R.toggle("grow",false);
assert.equal(R.matches(shape,map).length,0);
R.toggle("grow",true);
const imported={enabled:true,log:[]};
R.importRows(imported,state.discoveries,true);
assert.equal(R.view(imported)[0].active,false);
assert.equal(imported.onlineFacts,undefined);
state.discoveries[0].at-=91*86400000;
assert.equal(R.matches(shape,map).length,0);await check();assert.equal(queries.length,2);
for(const result of [verify([t]),verify([item(),item("Q222")]),verify([]),null,{state:"cited",id:"bad"}]){
  reset();R.toggle("onlineFacts",true);source=result;await check();await check();
  assert.equal(R.matches(shape,map).length,0);assert.equal(queries.length,1);
}
reset();
const mark=(face,patch={})=>({...question,face,verdict:"right",answer:term,feedbackVersion:4,...patch});
state.log=[mark("题甲"),mark("题甲"),mark("题乙",{revised:true}),mark("题丙",{feedbackVersion:0})];
assert.equal(R.matches(sound,map).length,0);
state.log.unshift(mark("题丁",{verdict:"wrong",answer:"别名",corrected:term}));
assert.equal(R.matches(sound,map)[0].answer,term);
assert.equal(R.view(state,{face:"题丁"})[0].active,false);
state.log.shift();assert.equal(R.matches(sound,map).length,0);
assert(!JSON.stringify(Prompt.messages(question,"pure",[{label:"x",text:"不得注入"}])).includes("不得注入"));
assert.deepEqual(Array.from(Prompt.budget([{label:"a",text:"一"},{label:"b",text:"一"},{label:"c",text:"大".repeat(400)}]),x=>x.text),["一"]);
reset();R.toggle("onlineFacts",true);
const calls=[];
const Solver=core.solver({Prompt,Research:R,
  Retriever:{assistance:()=>({blocks:[],rules:[]})},
  Evidence:{grade:r=>({tier:r.answer?3:0,issues:[],facts:[]}),decide:rows=>({winner:rows.find(x=>x.r.answer)})},
  thinkBegin:()=>({parts:[]}),thinkFinish:()=>null,
  callLLMJSON:(_,messages,cap,progress,opt)=>{
    calls.push(messages);opt.session.requestCount++;opt.pool.left--;
    const obj=calls.length===1?{answer:"",need:term}:{answer:term,decision:"proposed"};
    opt.onParsed(obj);return obj;
  }});
const out=await Solver.run({p:question,ctx:{}});
assert.equal(out.result.answer,term);assert.equal(out.trace.requests,2);
assert.equal(queries.length,1);assert.equal(out.trace.discovery.requests,1);
assert.doesNotMatch(JSON.stringify(calls[0]),/陆机/);
assert.match(JSON.stringify(calls[1]),/已核类别/);
assert.equal(out.trace.tokens,null);
console.log("PASS · isolated claim selection, scope, retention, suspension, human evidence, prompt budget and two-round handoff");
