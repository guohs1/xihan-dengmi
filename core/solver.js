"use strict";
window.DengmiCore = window.DengmiCore || {};
window.DengmiCore.solver = function ({Research,Prompt,Retriever,Evidence,callLLMJSON,solveIssues,thinkBegin,thinkFinish}) {

async function run(options) {
  const {cfg,p,mode="auto",deep=false}=options;
  if (!["pure","solo","glyph","auto"].includes(mode)) throw Error("未知模式");
  const allowed=Research.permission(p,mode);
  const session=thinkBegin(cfg,Prompt.messages(p,mode,null,null,allowed),{kind:"智能作答",face:p.face,cat:p.cat,hint:p.hint});
  session.requestCount=0;
  session.trace={mode,limit:deep&&["auto","glyph"].includes(mode)?3:2,requests:0,
    first:"",attempts:[],materials:[],chosen:null};
  try {
    const output=await rounds(options,session,allowed);
    session.trace.tokens=session.parts.length===session.requestCount&&session.parts.every(c=>c.usage?.total!=null)
      ?session.parts.reduce((sum,c)=>sum+c.usage.total,0):null;
    const log=thinkFinish(session,output.result,null);
    if(log) Object.defineProperty(output.result,"_attemptId",{value:log.id});
    return output;
  } catch(e) {
    if(!options.signal?.aborted) thinkFinish(session,null,e);
    throw e;
  }
}

function review(last,best){
  if(last?.error)return {状态:"上轮缺少完整答案，重新提交简短完整 JSON"};
  const word=last?.answer||last?.submitted?.answer||best?.r.answer;
  const info={疑点:last?.issues?.slice(0,2).join("、").slice(0,94)||"重查证据和歧义"};
  if(typeof word==="string" && word.trim() && word.length<=22)info.待核候选=word;
  return info;
}
async function rounds({cfg,p,ctx,local,mode="auto",deep=false,signal,onDelta},session,allowed) {
  const canAssist=mode==="auto" || mode==="glyph";
  const trace=session.trace;
  const pool={left:trace.limit,recovered:false,assistNext:canAssist};
  const rows=[], notices=[];
  let best, tied=false, candidates;
  for(let round=0;round<(canAssist?trace.limit:1)&&pool.left>0;round++){
    if(signal?.aborted)throw Error("已取消");
    const assist=round>0, previous=trace.attempts.at(-1);
    const interrupted=["OUTPUT_LIMIT","EMPTY_CONTENT"].includes(previous?.error);
    if(assist&& !candidates)candidates=(typeof local==="function"?local():local)||[];
    const pack=assist?Retriever.assistance(p,ctx,candidates,mode):{blocks:[],rules:[]};
    if(assist){
      const evidence=Research.material(trace.discovery);
      if(evidence)pack.blocks.unshift(evidence);
      pack.blocks=Prompt.budget(pack.blocks);
      pack.rules=pack.rules.filter(rule=>pack.blocks.some(b=>b.label==="已审核规律"&&b.text.includes("["+rule.id+"]")));
    }
    const messages=Prompt.messages(p,mode,pack.blocks,assist?review(previous,best):"",allowed);
    const entry={stage:interrupted?"截断或空响应后复核":assist?"辅助复核":"独立分析",
      chars:messages.reduce((n,m)=>n+m.content.length,0),ids:pack.rules.map(x=>x.id),issues:[],facts:[],types:[]};
    trace.attempts.push(entry);
    if(assist){entry.materials=pack.blocks;trace.materials=pack.blocks;}
    let r, proof;
    const start=session.requestCount;
    try {
      r=await callLLMJSON(cfg,messages,32768,interrupted?undefined:onDelta,{
        requireSteps:true,relay:!!onDelta,face:p.face,cat:p.cat,hint:p.hint,signal,pool,single:true,session,
        onProof:value=>{proof=value},
        onParsed:obj=>{
          if(JSON.stringify(obj).length<=12000)entry.submitted=obj;
          else entry.omitted=true;
        }
      });
    }catch(e){
      entry.error=e.code||"请求失败";entry.reason="无有效正文或请求失败";
      if(signal?.aborted||e.code==="FILTERED")throw e;
      if(canAssist&&pool.left&&round===0&&["BAD_JSON","OUTPUT_LIMIT","EMPTY_CONTENT"].includes(e.code)){
        notices.push("首轮未取得完整解答，已转入辅助复核。");continue;
      }
      if(!rows.length)throw e;
      notices.push("复核未完成。"+e.message);break;
    }finally{
      entry.requests=session.requestCount-start;trace.requests=session.requestCount;
    }
    if(signal?.aborted)throw Error("已取消");
    const grade=Evidence.grade(r,p,solveIssues,proof);
    Object.assign(entry,{answer:r.answer,decision:r.decision,...grade});
    if(!round)trace.first=r.answer;
    if(!ctx?.retrievalOff && mode==="auto" && (!trace.discovery || trace.discovery.state==="empty")){
      const discovery=await Research.check({p,answer:r.answer,need:entry.submitted?.need,extra:ctx?.extra,allowed,signal});
      if(signal?.aborted)throw Error("已取消");
      if(discovery)trace.discovery={...discovery,round:round+1,summary:Research.summary(discovery)};
    }
    rows.push({r,entry,rules:pack.rules});
    ({winner:best,tied}=Evidence.decide(rows));
    const verified=best?.entry.tier===4;
    if(best&&!tied&&(!deep||assist)&&(verified||(best.r.decision==="proposed"&&best.entry.tier>=3)))break;
  }
  if(!rows.length)throw Error("未取得有效候选");
  let result,selected=[];
  if(!best||tied){
    const choices=tied?[...new Set(rows.filter(v=>v.entry.tier===best.entry.tier&&
      v.entry.issues.length===best.entry.issues.length).map(v=>v.r.answer))].sort():[];
    const why=tied?"候选冲突，证据相当："+choices.join("、")+"。暂不定案。":"未找到通过核验的候选，请查看分轮记录。";
    notices.push(why);
    result={answer:"",steps:[],methods:[],decision:tied?"tentative":"unresolved",confidence:"存疑",notes:why,alternatives:choices};
  }else{
    result=best.r;selected=best.rules;
    trace.chosen=trace.attempts.indexOf(best.entry)+1;
    if(best.entry.tier===1){result.decision="tentative";result.confidence="存疑"}
  }
  trace.warning=notices.join(" ");
  return {result,selected,trace,warning:trace.warning};
}
return {run};
};