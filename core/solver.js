"use strict";
/* 溪寒灯谜 · solver */
window.DengmiCore = window.DengmiCore || {};
window.DengmiCore.solver = function ({norm,Prompt,Retriever,callLLMJSON,solveIssues,thinkBegin,thinkFinish}) {

const rank={unresolved:0,tentative:1,proposed:2};
async function run(options) {
  const {cfg,p,mode="auto"}=options;
  const session=thinkBegin(cfg,Prompt.messages(p,mode),{kind:"智能作答",face:p.face,cat:p.cat,hint:p.hint});
  session.requestCount=0;
  try {
    const output=await rounds(options,session);
    const log=thinkFinish(session,output.result,null);
    if(log) Object.defineProperty(output.result,"_attemptId",{value:log.id});
    return output;
  } catch(e) {
    if(!options.signal?.aborted) thinkFinish(session,null,e);
    throw e;
  }
}
async function rounds({cfg,p,ctx,local,mode="auto",deep=false,signal,onDelta},session) {
  if (!["pure","solo","glyph","auto"].includes(mode)) throw Error("未知模式");
  const canAssist=mode==="auto" || mode==="glyph";
  const limit=deep && canAssist ? 3 : 2;
  const pool={left:limit,recovered:false,assistNext:canAssist};
  let interrupted="";
  const trace={mode,limit,requests:0,first:"",attempts:[],materials:[]};
  let best=null, selected=[], warning="";
  for (let round=0;round<(deep?3:2) && pool.left>0;round++) {
    if(signal?.aborted) throw Error("已取消");
    const assist=round>0;
    if(assist && !canAssist) break;
    const pack=assist ? Retriever.assistance(p,ctx,typeof local==="function"?local():local,mode) : {blocks:[],rules:[]};
    const gap=!assist?"":interrupted?
      "上一轮未生成完整正文。优先核验参考候选，逐项检查删减、重组与谜目，不合则放弃。分段只照录谜面原词，操作与结果各写一次；只给简短完整 JSON，不穷举。":
      best?.decision==="proposed"?"独立复核，寻找遗漏与反例，保留能闭合的结果。":
      "重新尝试不同断句或组字方式。上轮问题："+(best?solveIssues(best,p).join("、").slice(0,90)||"依据不足":"缺少有效 JSON");
    const messages=Prompt.messages(p,mode,pack.blocks,gap);
    const stage=interrupted?"截断或空响应后复核":assist?"辅助复核":"独立分析";
    const entry={stage,chars:messages.reduce((n,m)=>n+m.content.length,0),ids:pack.rules.map(x=>x.id)};
    trace.attempts.push(entry);
    if (assist) trace.materials=pack.blocks;
    let r;
    try {
      r=await callLLMJSON(cfg,messages,393216,interrupted?undefined:onDelta,{
        requireSteps:true,face:p.face,cat:p.cat,hint:p.hint,signal,pool,single:true,session
      });
    } catch(e) {
      entry.error=e.code||"请求失败";
      if(signal?.aborted || e.code==="FILTERED") throw e;
      if(canAssist && pool.left && round===0){
        if(e.code==="BAD_JSON") continue;
        if(e.code==="OUTPUT_LIMIT" || e.code==="EMPTY_CONTENT"){
          interrupted=e.code;
          warning=(e.code==="OUTPUT_LIMIT"?"首轮输出达到上限":"首轮未返回正文")+"，以下为辅助复核结果。";
          continue;
        }
      }
      if(!best) throw e;
      warning="复核未完成，保留已有结果。"+e.message;
      break;
    }
    if(signal?.aborted) throw Error("已取消");
    entry.answer=r.answer;
    entry.decision=r.decision;
    if(!round) trace.first=r.answer;
    if (best && best.decision==="proposed" && r.decision==="proposed" && norm(best.answer)!==norm(r.answer)) {
      warning="两轮候选冲突（"+best.answer+" / "+r.answer+"），请核对后再学习。";
      best.decision="tentative"; best.confidence="存疑";
      break;
    }
    if (!best || rank[r.decision]>rank[best.decision]) {
      best=r; selected=pack.rules;
    }
    if (best.decision==="proposed" && (!deep || assist)) break;
  }
  if(!best) throw Error("未取得有效候选");
  trace.requests=limit-pool.left;
  return {result:best,selected,trace,warning};
}

return {run};
};
