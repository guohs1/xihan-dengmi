"use strict";
// Learn individual term/category relations, never whole answers, prompt text or remote instructions.
window.DengmiCore=window.DengmiCore||{};
window.DengmiCore.research=function({Knowledge,Coach,norm,learnLocal,save,lookup}){
const online=["数学家","物理学家","化学家","诗人","作家","画家","电影","城市"];
const topics=[...online,"数学","物理","化学","成语","医疗","三国人物","水浒人物"];
const knownStates=["cited","uncited","missing","ambiguous","unavailable","imported"];
const lifetime=90*86400000;
const valid=term=>typeof term==="string"&&/^\p{Script=Han}{2,6}$/u.test(term)&&
  !/未知|不详|无解|未解|存疑|暂无|待查|不确定|没找到|不知道|无法|答案|谜底|以上|提示词|不适用|不清楚|查询/.test(term);
const key=(kind,term)=>kind+"_"+term;
const qid=id=>typeof id==="string"&&/^Q[1-9]\d{0,11}$/.test(id);
const text={
  cited:"结构与引证字段通过，已收为分类线索", uncited:"条目没有符合要求的引证，未启用",
  missing:"未查到符合要求的条目，未启用", ambiguous:"重名或搜索结果过多，未启用",
  unavailable:"查证暂不可用，保留原作答", imported:"备份导入，待重新核对",
  confirmed:"两个不同谜面的人工标注相符", single:"仅一次人工标注，未启用",
  disabled:"已停用", stale:"已过期，待重新核对", cached:"命中已核分类线索",
  off:"本机未收录，联网查证未开启", local:"本机未收录，此类仅从人工标注学习",
  empty:"没有可安全查证的候选词，未联网", failed:"本机保存失败，未启用"
};
function category(p){
  const cat=norm(p.cat).replace(/^(?:打|猜)?(?:[一二三四五六两1-6]字|一)?/u,"").replace(/(?:一|1)$/u,"");
  if(online.includes(cat))return cat;
  if(/^(?:影片|片名|电影名|电影片名)$/.test(cat))return "电影";
  if(/^(?:城市名|市名)$/.test(cat))return "城市";
  if(/^(?:数学|化学|物理)(?:学)?(?:术语|名词|用语)?$/.test(cat))return cat.slice(0,2);
  if(/^(?:医学|医疗)(?:术语|名词|用语)$/.test(cat))return "医疗";
  if(cat==="成语")return cat;
  if(/^(?:三国|水浒)(?:演义|传)?人(?:物|名)?$/.test(cat))return cat.slice(0,2)+"人物";
  return "";
}
function fits(term,p){
  const n=Coach.lengthOf(p.cat);
  return valid(term)&&(!n||Array.from(term).length===n)&&!Array.from(term).some(c=>norm(p.face).includes(c));
}
function enabled(st){return st.enabled && st.grow!==false;}
function cached(st){
  return (Array.isArray(st.discoveries)?st.discoveries:[]).filter(r=>
    r&&online.includes(r.kind)&&valid(r.term)&&knownStates.includes(r.state)&&Number.isFinite(r.at)&&
    (!["cited","uncited"].includes(r.state)||qid(r.id))).slice(0,160);
}
function muted(st,kind,term){
  return Array.isArray(st.mutedTerms)&&st.mutedTerms.includes(key(kind,term));
}
function live(row){
  if(row.state==="imported")return false;
  const age=Date.now()-row.at;
  return age>=0&&age<(row.state==="cited"?lifetime:row.state==="unavailable"?600000:86400000);
}
function view(st,exclude){
  const all=new Map(),seen=new Set();
  for(const r of cached(st)){
    const k=key(r.kind,r.term);
    if(!all.has(k))all.set(k,{kind:r.kind,term:r.term,id:qid(r.id)?r.id:"",at:r.at,
      state:live(r)||r.state==="imported"?r.state:"stale",count:0});
  }
  for(const row of st.log.slice(0,300)){
    if(!row||row.feedbackVersion!==4||row.revised||!["right","wrong"].includes(row.verdict))continue;
    const kind=category(row), f=norm(row.face), kf=kind+"_"+f;
    if(!kind||!f||f===norm(exclude?.face)||seen.has(kf))continue;
    seen.add(kf);
    if(row.known||row.conflict||row.learningPaused)continue;
    const term=row.verdict==="wrong"?row.corrected:row.finalAnswer||row.answer;
    if(!fits(term,row)||Knowledge.groups(row,{}).some(([,d])=>d.entries.includes(term)))continue;
    const k=key(kind,term),r=all.get(k)||{kind,term,state:"single",count:0};
    r.count++;
    if(r.count>=2 && r.state!=="cited"){r.state="confirmed";r.id="";}
    all.set(k,r);
  }
  return [...all.values()].map(r=>{
    const disabled=muted(st,r.kind,r.term);
    return {...r,disabled,active:enabled(st)&&!disabled&&["confirmed","cited"].includes(r.state)};
  });
}
function matches(p,map){
  const kind=category(p), st=learnLocal();
  if(!kind||!enabled(st))return [];
  const rows=view(st,p).filter(r=>r.active&&r.kind===kind&&fits(r.term,p));
  if(!rows.length)return [];
  return Knowledge.transfer(p,map,rows).slice(0,4);
}
function gaps(st){
  const counts=new Map(),seen=new Set();
  for(const x of st.log.slice(0,300)){
    const d=x?.discovery;
    if(x?.feedbackVersion!==4 || !d||!topics.includes(d.kind)||x.learningPaused)continue;
    const k=d.kind+"_"+norm(x.face);
    if(seen.has(k))continue;
    seen.add(k);
    if(!["uncited","ambiguous","missing","unavailable","empty","off","local"].includes(d.state))continue;
    counts.set(d.kind,(counts.get(d.kind)||0)+1);
  }
  return [...counts].sort((a,b)=>b[1]-a[1]).slice(0,5);
}
function permission(p,mode){
  if(mode!=="auto")return false;
  const st=learnLocal();
  return !!(enabled(st)&&st.onlineFacts===true&&online.includes(category(p)));
}
function toggle(option,value){
  if(!["onlineFacts","grow"].includes(option))return;
  const st=learnLocal();
  st[option]=!!value;
  save(st);
}
function mute(kind,term){
  if(!topics.includes(kind)||!valid(term))return;
  const st=learnLocal(),list=new Set(Array.isArray(st.mutedTerms)?st.mutedTerms:[]),k=key(kind,term);
  if(!list.delete(k))list.add(k);
  st.mutedTerms=[...list];
  save(st);
}
function summary(r){
  const id=qid(r.id)?" · Wikidata "+r.id:"";
  return r.kind+(r.term?"「"+r.term+"」":"")+" · "+(text[r.state]||"待核对")+id;
}
function importRows(st,rows,replace){
  const list=replace?[]:cached(st),keys=new Set(list.map(r=>key(r.kind,r.term)));
  for(const x of (Array.isArray(rows)?rows:[]).slice(0,160)){
    if(!x||!valid(x.term)||!online.includes(x.kind)||keys.has(key(x.kind,x.term)))continue;
    list.push({kind:x.kind,term:x.term,id:qid(x.id)?x.id:"",state:"imported",at:0});
    keys.add(key(x.kind,x.term));
  }
  st.discoveries=list.slice(0,160);
}
async function check({p,answer,need,extra,allowed,signal}){
  const st=learnLocal(),kind=category(p);
  if(!enabled(st)||!kind||!p.face||Knowledge.gridOf(p))return;
  const term=fits(answer,p)?answer:fits(need,p)?need:"";
  function report(state,id="",requests=0){return {kind,term,state,id,requests};}
  if(!term)return !answer?report("empty"):undefined;
  if(Knowledge.groups(p,extra).some(([,d])=>d.entries.includes(term)))return;
  if(muted(st,kind,term))return report("disabled");
  const match=view(st,p).find(r=>r.kind===kind&&r.term===term&&r.active);
  if(match)return report(match.state==="confirmed"?"confirmed":"cached",match.id);
  if(!online.includes(kind))return report("local");
  const prev=cached(st).find(r=>r.kind===kind&&r.term===term);
  if(prev&&live(prev))return report(prev.state,prev.id);
  if(!allowed||st.onlineFacts!==true)return report("off");
  if(signal?.aborted)throw Error("已取消");
  let state="unavailable",id="";
  try{
    const data=await lookup({kind,term},signal);
    if(["missing","ambiguous"].includes(data?.state))state=data.state;
    if(["uncited","cited"].includes(data?.state)&&qid(data.id)){state=data.state;id=data.id;}
  }catch{}
  if(signal?.aborted)throw Error("已取消");
  const fresh=learnLocal();
  if(!enabled(fresh)||fresh.onlineFacts!==true||muted(fresh,kind,term))return report("disabled","",1);
  const records=cached(fresh);
  const row={kind,term,state,id,at:Date.now()};
  fresh.discoveries=[row,...records.filter(r=>r.term!==term||r.kind!==kind)].slice(0,160);
  try{save(fresh);}catch{return report("failed","",1);}
  return report(state,id,1);
}
function material(event){
  if(!event||!["cited","cached","confirmed"].includes(event.state))return;
  const s=learnLocal();
  if(!enabled(s)||muted(s,event.kind,event.term))return;
  return {label:"已核类别",text:event.term+"属于"+event.kind+"（"+(event.id||"两题人工标注")+"）。仅证类别，仍须逐段扣面。"};
}
return {gaps,permission,category,check,view,matches,material,summary,toggle,mute,cached,importRows};
};
