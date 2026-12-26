import assert from "node:assert/strict";
import {ctx,L} from "./eval_harness.mjs";
const {Feedback:f,Knowledge,Retriever}=L.v4;
const draft={face:"鸿雁远来",cat:"二字词",answer:"来信",explain:"指书信。借代：鸿雁→书信",
  errorTypes:["别解"],key:"private",prompt:"private",status:"approved",enabled:true};
const issue=new URL(f.issue(draft));
assert.equal(issue.host,"github.com");
assert(!issue.href.includes("private"));
const item=JSON.parse(issue.searchParams.get("body").split("\n")[2]).items[0];
assert.equal(item.status,"pending");assert.equal(item.enabled,false);assert.equal(item.transfer.kind,"image");
assert.equal(item.errorTags[0],"别解");
assert(!f.issue({...draft,explain:"api_key=hidden"}));
assert(!f.issue({...draft,explain:""}));
const core=ctx.window.DengmiCore,approved=core.storage({LEARN_KEY:"test"}).approved;
assert(!approved({...item,state:"approved",enabled:true}));
let rows=[];
const t=core.transfer({norm:x=>x,Knowledge,approved,shared:()=>rows});
const st={enabled:true,log:[]};
for(const [kind,trigger,target,n] of [
  ["image","鸿雁","书信",2],["negative","明","日口",2],
  ["group","各去","去首",2],["grid","倒读","秋千格",3]]){
  const p={face:trigger+"杏李头",cat:"二字词",hint:""};
  rows=["甲","乙","丙"].slice(0,n).map((s,i)=>({...item,face:trigger+s,answer:"词"+s,enabled:true,
    status:"approved",state:"approved",transfer:{kind,trigger,target},batch:"issue-"+i}));
  assert.equal(t.hints(p,st).length,1,kind);
  assert.equal(t.hints(p,st,"issue-0").length,0);
  assert.equal(t.hints({...p,face:rows[0].face},st).length,0);
  assert.equal(t.hints({...p,hint:"卷帘格"},st).length,0);
  assert.equal(t.hints(p,{...st,enabled:false}).length,0);
  assert.equal(t.hints({...p,cat:"其他"},st).length,0);
  rows.push({...rows[0],face:trigger+"冲突",answer:"异",transfer:{kind,trigger,target:kind==="group"?"去尾":kind==="grid"?"卷帘格":"其他"}});
  assert.equal(t.hints(p,st).length,0);
}
rows=[];
const log=["甲","乙"].map(s=>({feedbackVersion:4,face:"鸿雁"+s,cat:draft.cat,verdict:"wrong",corrected:s,correctionExplain:draft.explain}));
assert.equal(t.hints(draft,{...st,log}).length,1);
log[0].conflict=true;
assert.equal(t.hints(draft,{...st,log}).length,0);
assert.equal(Retriever.assistance(draft,{retrievalOff:true},[],"auto").blocks.length,0);
console.log("PASS pending projection, privacy, public/local transfer and withdrawal");
