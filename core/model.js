"use strict";
/* 溪寒灯谜 · model */
window.DengmiCore = window.DengmiCore || {};
window.DengmiCore.model = function ({Coach,thinkNote,thinkBegin,thinkFinish,parseFinal,solveIssues}) {
function llmSnippet(t) { return String(t || "").replace(/\s+/g, " ").trim().slice(0, 200); }
function responseError(status,detail,phase,retry){
  const timeout=[408,504,524].includes(status);
  const where={
    headers:"站点代理等待上游响应头超时",first:"上游已连接，但未及时返回首个数据分片",
    body:"站点代理等待上游完整正文超时",idle:"上游数据流等待超时",
    total:"单次请求已达代理总时限",upstream:"上游网关超时",client:"浏览器等待响应超时"
  };
  const safe=typeof detail==="string"&&!/<[a-z!]/i.test(detail)?llmSnippet(detail):"";
  const text=timeout?(where[phase]||"网关超时，未收到完整作答"):
    status>=500?(phase==="format"?"上游响应格式异常":"网关或上游服务暂时不可用"):
    safe||"接口请求未成功";
  const suffix=phase==="client"?"":"（HTTP "+status+"）";
  return Object.assign(new Error(text+suffix),{status,code:timeout?"TIMEOUT":"HTTP_ERROR",
    retryAfter:Math.max(0,Number(retry)||0),noReplay:timeout||status===502||status===503});
}
/* Only assistant text is an answer. Never promote hidden reasoning or arbitrary tool output. */
function llmText(v) {
  if (typeof v==="string") return v;
  if (Array.isArray(v)) return v.map(llmText).join("");
  if (!v || typeof v!=="object" || (v.type && !["text","output_text","input_text"].includes(v.type))) return "";
  return llmText(v.text || v.content || v.value);
}
function llmReasoning(o) { return o ? llmText(o.reasoning_content || o.reasoning) : ""; }
function finalText(choice) {
  if (!choice) return "";
  return [choice.message?.content,choice.text,choice.delta?.content]
    .map(llmText).find(s=>s.trim()) || "";
}
function callLLMOnce(cfg, messages, maxTokens, onDelta) {
  let usage=null;
  function recordUsage(u){
    if(!u)return;
    const num=n=>Number.isSafeInteger(n)&&n>=0?n:null;
    const input=num(u.prompt_tokens??u.input_tokens),output=num(u.completion_tokens??u.output_tokens);
    const total=num(u.total_tokens)??(input!=null&&output!=null?input+output:null);
    if(total!=null)usage={input,output,total};
  }
  function finish(content, reasoning, reason, mode) {
    thinkNote(cfg._thinkCtx,cfg,messages,content,reasoning,Date.now()-attemptStart,mode,usage,reason);
    if (reason==="content_filter" || reason==="refusal") {
      throw Object.assign(new Error("服务商已过滤本次输出"),{code:"FILTERED"});
    }
    var visible=content.replace(/^\s*(?:<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>\s*)+/i,"").trim();
    if (/^<think(?:ing)?>/i.test(visible)) visible="";
    if (reason==="length" && !(cfg._budget && Coach.parse(visible))) {
      throw Object.assign(new Error("输出达到上限，未返回完整正文"),{code:"OUTPUT_LIMIT"});
    }
    if (!visible) {
      var detail = reasoning ? "仅收到推理片段" : "未收到有效文本";
      throw Object.assign(new Error(mode+"响应未返回最终正文（"+detail+"）"),{code:"EMPTY_CONTENT"});
    }
    return visible;
  }
  /* OpenRouter 推理模型思考占额度：抑制思考强度且不回传思考，防 max_tokens 被思考耗尽写不到 JSON。 */
  var useReasoning = !_paramBadReasoning[cfg.baseUrl + "|" + cfg.model] && (cfg.provider === "openrouter" || /openrouter\.ai/i.test(cfg.baseUrl || "") || /qwen|glm|deepseek-r1|reason|think/i.test(cfg.model || ""));
  var attemptStart = 0;
  async function attempt(stream, withReasoning, tokens, recovery) {
    if (cfg._signal?.aborted) throw new Error("已取消");
    if (cfg._budget) {
      if (cfg._budget.left>0) cfg._budget.left--;
      else if (recovery===true && cfg._budget.recovery) cfg._budget.recovery=false;
      else throw new Error("已达本轮请求上限。");
    }
    if(cfg._thinkCtx) cfg._thinkCtx.requestCount++;
    usage=null;
    attemptStart = Date.now();
    var url, payload;
    if (cfg.mode === "proxy") {
      url = "/api/llm";
      payload = { baseUrl: cfg.baseUrl, model: cfg.model, key: cfg.key,
                  messages: messages, temperature: 0.25, max_tokens: tokens || maxTokens || 600, stream: !!stream };
    } else {
      url = cfg.baseUrl + "/chat/completions";
      payload = { model: cfg.model, messages: messages, temperature: 0.25,
                  max_tokens: tokens || maxTokens || 600, stream: !!stream };
    }
    if(cfg.mode==="proxy"&&(onDelta||cfg._relay))payload.relay="sse-v1";
    if (withReasoning) { payload.reasoning = { effort: "low", exclude: true }; payload.enable_thinking = false; }
    var ctrl = ("AbortController" in window) ? new AbortController() : null;
    if(ctrl && cfg._signal) cfg._signal.addEventListener("abort",()=>ctrl.abort(),{once:true});
    var idleMs = stream ? 90000 : 150000, timer = null;
    function arm(stop) {
      if (!ctrl) return;
      clearTimeout(timer);
      if (!stop) timer = setTimeout(function () { ctrl.abort(); }, idleMs);
    }
    arm();
    return fetch(url, {
      method: "POST",
      headers: cfg.mode==="proxy" ? {"Content-Type":"application/json"} : { "Content-Type": "application/json", "Authorization": "Bearer " + cfg.key },
      body: JSON.stringify(payload),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      var ct = ((res.headers && res.headers.get("Content-Type")) || "").toLowerCase();
      if (res.ok && res.body && res.body.getReader && ct.indexOf("text/event-stream") >= 0)
        return readSSE(res, arm, onDelta);
      return res.text().then(function (txt) {
        clearTimeout(timer);
        let j;
        try {j=JSON.parse(txt)}catch{}
        if(!res.ok||j?.error){
          const status=res.ok?(Number(j.error.status)||502):res.status;
          throw responseError(status,j?.error?.message||j?.message||j?.error,
            j?.error?.upstream_status?"upstream":"",res.headers?.get("Retry-After"));
        }
        if(!j||typeof j!=="object"){
          throw Object.assign(new Error("接口未返回 JSON 或流式数据（HTTP "+res.status+"）"),{noReplay:true});
        }
        recordUsage(j.usage);
        var choice=j.choices?.[0];
        var content=finalText(choice), reasoning=llmReasoning(choice?.message || choice?.delta);
        if (onDelta && content) onDelta(content,"");
        return finish(content,reasoning,choice?.message?.refusal?"refusal":choice?.finish_reason,"非流式");
      });
    }).catch(function(err) {
      if (err?.name==="AbortError" && !cfg._signal?.aborted)
        throw responseError(504,"","client");
      throw err;
    }).finally(function(){arm(true);});
  }
  async function readSSE(res, arm, onDelta) {
    var reader=res.body.getReader(), dec=new TextDecoder();
    var buf="", content="", snapshot="", reasoning="", finishReason="", done=false;
    function handleLine(line) {
      if (done) return;
      line=line.trim();
      if(line.startsWith(":")){if(!content&&!snapshot&&!reasoning&&onDelta)onDelta("","");return}
      if (!line.startsWith("data:")) return;
      var data=line.slice(5).trim();
      if (data==="[DONE]") { done=true; return; }
      if (!data) return;
      var j;
      try { j=JSON.parse(data); } catch (_) { return; }
      if(j.error)throw responseError(Number(j.error.status)||502,j.error.message||j.error,j.error.stage,j.error.retryAfter);
      recordUsage(j.usage);
      var ch=j.choices?.[0];
      if (!ch) return;
      if (ch.finish_reason && finishReason!=="refusal") finishReason=ch.finish_reason;
      if (ch.finish_reason==="content_filter" || ch.delta?.refusal || ch.message?.refusal) finishReason="refusal";
      var part=llmText(ch.delta?.content);
      var full=llmText(ch.message?.content);
      if (full.trim()) snapshot=full;
      if (part) content+=part;
      else if (!full) content+=llmText(ch.text);
      reasoning+=llmReasoning(ch.delta) || llmReasoning(ch.message);
      if (onDelta && (part || full || reasoning)) onDelta(content || snapshot,reasoning);
    }
    try {
      while (!done) {
        var r=await reader.read();
        buf+=dec.decode(r.value,{stream:!r.done});
        var lines=buf.split("\n");
        buf=lines.pop();
        lines.forEach(handleLine);
        if (r.done) { handleLine(buf); break; }
        arm();
      }
      // Some gateways emit both deltas and a final full message; never append both.
      var body = snapshot && (!content.trim() || snapshot.startsWith(content) || Coach.parse(snapshot))
        ? snapshot : content;
      return finish(body,reasoning,finishReason,"流式");
    } finally {
      arm(true);
      reader.cancel().catch(function(){});
    }
  }
  function tryAttempt(stream) {
    return attempt(stream, useReasoning).catch(function (err) {
      /* 渠道不支持该输出上限：回退 32768 在预算内重试一次并提示。 */
      if ((!cfg._budget || cfg._budget.left) && (maxTokens || 600) > 32768 && !got && [400,422].includes(err.status) &&
          /max_tokens|max(?:imum)?[^.]{0,40}(?:output|tokens?)|output[^.]{0,40}(?:limit|exceed|maximum)|too large|exceed/i.test(String((err && err.message) || err))) {
        if (onDelta) onDelta("（渠道拒绝 " + (maxTokens || 600) + " 输出上限，已回退 32768 重试…）", "");
        got = false;
        return attempt(stream, useReasoning, 32768);
      }
      /* 上游不认识 reasoning 参数：去掉后重试一次 */
      if (err.status===400 && (!cfg._budget || cfg._budget.left) && useReasoning && !got && /reasoning|enable_thinking|unknown.*(parameter|field)|unrecognized|unsupported|invalid/i.test(String((err && err.message) || err))) {
        _paramBadReasoning[cfg.baseUrl + "|" + cfg.model] = 1; /* 记住不兼容，下次不再发送 */
        return attempt(stream, false);
      }
      throw err;
    });
  }
  var got = false, userOnDelta = onDelta;
  if (onDelta) onDelta = function (c,r) { if (c || r) got=true; userOnDelta(c,r); };
  return tryAttempt(!!onDelta).catch(function (err) {
    if (got&&!err.code)err.noReplay=true;
    if (cfg._signal?.aborted || err.noReplay || err.code==="FILTERED") throw err;
    if (err.code==="EMPTY_CONTENT" || err.code==="OUTPUT_LIMIT") {
      // Assisted modes spend the next slot on a changed prompt, never on an identical replay.
      if (cfg._budget?.assistNext) throw err;
      if (cfg._budget && !cfg._budget.left && !cfg._budget.recovery) throw err;
      if (cfg._budget?.recovered) throw err;
      if (cfg._budget) cfg._budget.recovered=true;
      var tokens=maxTokens || 600;
      if (err.code==="OUTPUT_LIMIT") tokens=32768;
      // A second identical stream does not repair a gateway that drops all deltas.
      return attempt(false,false,tokens,true);
    }
    if (!onDelta || got || (cfg._budget && !cfg._budget.left) || (err.status && err.status!==400)) throw err;
    return tryAttempt(false);
  });
}

/* ===== 统一模型调用层 v2.6.5（借鉴 WeduBoard MODEL-CALLS）=====
   串行队列+最小间隔防批量限流；限流退避遵守 Retry-After，网关超时不重发； */
var _llmQueue = Promise.resolve(), _llmLastAt = 0, _paramBadReasoning = {};
function _sleep(ms){return new Promise(function(r){setTimeout(r,ms);});}
function _isRetryable(e){var m=String((e&&e.message)||e);return (e&&[408,425,429,499,500,502,503,504].indexOf(e.status)>=0)||/429|502|503|504|超时|timed?\s*out|rate limit|限流|Failed to fetch|NetworkError/i.test(m);}

function callLLM(cfg, messages, maxTokens, onDelta){
  var run=function(){return _callLLMInner(cfg,messages,maxTokens,onDelta);};
  var p=_llmQueue.then(run,run);
  _llmQueue=p.then(function(){},function(){});
  return p;
}
function _callLLMInner(cfg,messages,maxTokens,onDelta){
  var gap=Math.max(0,3000-(Date.now()-_llmLastAt));
  return _sleep(gap).then(function(){
    _llmLastAt=Date.now();
    var attemptNo=0;
    function go(){
      attemptNo++;
      return callLLMOnce(cfg,messages,maxTokens,onDelta).catch(function(err){
        if (err.noReplay || cfg._signal?.aborted || (cfg._budget && !cfg._budget.left)) throw err;
        if(_isRetryable(err)&&attemptNo<3){
          var wait=(err&&err.retryAfter)?Math.min(60000,err.retryAfter*1000):Math.min(30000,2000*Math.pow(2,attemptNo-1))+Math.random()*1000;
          if(onDelta)onDelta("（上游限流/故障，"+Math.round(wait/1000)+" 秒后自动重试第 "+attemptNo+" 次…）","");
          return _sleep(wait).then(go);
        }
        throw err;
      });
    }
    return go();
  });
}

function llmErrHint(err, cfg) {
  if (err.code==="TIMEOUT") return "已停止自动重发，避免重复计费。稍后可手动重试。";
  if (err.code==="EMPTY_CONTENT") return "接口已响应，但没有可用的最终答案。请查看复盘中的请求记录，或尝试其他模型。";
  if (err.code==="OUTPUT_LIMIT") return "输出达到上限，请缩短提示或选择支持更长输出的模型。";
  if (err.code==="FILTERED") return "本次请求已停止，不会自动重试。";
  var m = String((err && err.message) || err || "");
  if (/Failed to fetch|NetworkError|Load failed|network/i.test(m))
    return cfg.mode === "direct"
      ? "浏览器直连被跨域（CORS）拦截或网络不通。把调用模式改成「代理」再试（移动云等多数接口必须走代理）。"
      : "经本站代理仍连不上：检查网络，或接口地址是否可达。";
  if (/资源不存在|404|not found|no such/i.test(m))
    return "接口路径不存在：检查 Base URL 是否完整（常见是少了 /v1，如移动云应为 https://ai.yun.139.com/api/llm/102001/v1），且不要把 /chat/completions 也填进去。";
  if (/无效的?\s*ApiKey|invalid.*(api.?key|key|token)|unauthorized|401|403|鉴权|认证失败/i.test(m))
    return "Key 无效或无权限：核对 API Key 是否填对、是否已开通该模型、是否过期。";
  if (/model.*(not|不存在|invalid)|模型.*(不存在|无效|未开通)|does not exist/i.test(m))
    return "模型名不存在或未开通：核对模型名拼写（如 huoshan_glm_5_3），或在服务商控制台确认已开通。";
  if (/429|quota|余额|insufficient|rate limit|限流/i.test(m))
    return "额度不足或被限流：查余额/免费额度，或稍后再试。";
  if (/502|503|bad gateway|service unavailable/i.test(m))
    return "连接未完成，请稍后重试。";
  if (/超时|timed?\s*out|AbortError|504/i.test(m))
    return "响应等待超时，请稍后重试。";
  if (/响应不是 JSON/.test(m))
    return "接口返回的不是 JSON：Base URL 可能填错（应填到 /chat/completions 之前那一段），或上游网关返回了错误页。";
  return "检查 Base URL、模型名、Key 与余额后重试。";
}
// A retry is another attempt at the whole puzzle. Never splice proofs across answers.
async function callLLMJSON(cfg, messages, maxTokens, onDelta, opts) {
  opts=opts || {};
  var ctx=opts.session || (opts.think ? thinkBegin(cfg,messages,opts.think) : null);
  if(ctx && !opts.session) ctx.requestCount=0;
  var quick=opts.requireSteps && opts.budget!==3;
  var budget=opts.pool || {left:quick?1:3,recovery:!!quick};
  cfg=Object.assign({},cfg,{_thinkCtx:ctx,_budget:budget,_signal:opts.signal,_relay:opts.relay===true});
  var best=null, next=messages;
  try {
    for (var n=0;n<(opts.single?1:3) && budget.left>0;n++) {
      if (opts.signal?.aborted) throw new Error("已取消");
      var txt=await callLLM(cfg,next,maxTokens,onDelta);
      if (opts.signal?.aborted) throw new Error("已取消");
      var r=parseFinal(txt,opts);
      if (r && (!opts.requireSteps || r.decision==="proposed")) { best=r; break; }
      if (r && (!best || r.decision==="tentative")) best=r;
      var gap=r ? solveIssues(r,opts).join("；") || "有缺口或矛盾" : "缺有效 JSON 正文";
      if (!r && n>=1) break;
      if(!opts.requireSteps) {
        next=messages.concat([{role:"user",content:"请按原任务要求重发一个完整 JSON 对象。"}]);
        continue;
      }
      next=messages.concat([{role:"user",content:"重新独立作答。上次问题："+gap.slice(0,160)+
        "。换一种断句、取舍或字形布局；允许改底或未解。只输出要求的完整 JSON。"}]);
    }
    if (!best) throw Object.assign(new Error("未取得符合格式的最终 JSON，请检查模型输出或选择深度复核。"),{code:"BAD_JSON"});
    var log=opts.session?null:thinkFinish(ctx,best,null);
    if (log) Object.defineProperty(best,"_attemptId",{value:log.id});
    return best;
  } catch (e) {
    if (opts.signal?.aborted) throw new Error("已取消");
    if(!opts.session) thinkFinish(ctx,null,e);
    throw e;
  }
}

return {callLLM,callLLMJSON,llmErrHint};
};
