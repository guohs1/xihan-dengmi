// Generated via node build_worker.mjs from functions/api/. Do not edit directly.
/* Cloudflare Pages Function: POST /api/llm
   BYOK 代理：用户自带 Key，只过路转发给模型厂商，不落盘、不记录 Key。
   基本防护：仅 https、拦截内网地址、参数校验、单 IP 内存限流（尽力而为）。
   relay=sse-v1 先发保活帧。旧客户端沿用 HTTP 状态码及原响应类型。 */

const hits = new Map(); // ip -> [timestamps]（单实例内存，冷启动即清）
const LIMIT = 20, WINDOW_MS = 60_000;
const FIRST_BYTE_MS = 55_000;   // 等上游响应头
const STREAM_IDLE_MS = 45_000;  // 流式中途无新数据
const NONSTREAM_MS = 110_000;   // 非流式整段等待

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status, headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
function isPrivateHost(host) {
  return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[::1\]|0\.)/.test(host)
    || host.endsWith(".local") || host.endsWith(".internal");
}
function snippet(text) {
  return String(text || "").replace(/\s+/g, " ").trim().slice(0, 300);
}
/* 上游出错/非 JSON：透传状态码 + 摘要，前端据此分类提示 */
function upstreamError(status, text, note) {
  const sn = status>=500 || /^\s*</.test(text) ? "" : snippet(text);
  const code = status >= 400 && status <= 599 ? status : 502;
  return json({
    error: {
      message: (note || "上游接口返回异常") + "（HTTP " + status + "）" + (sn ? "：" + sn : ""),
      upstream_status: status,
      upstream_snippet: sn,
    },
  }, code);
}

// Opt-in envelope. Only complete SSE lines are forwarded, so a heartbeat cannot
// split a UTF-8 code point or JSON payload. Upstream deadlines ignore our pulses.
function relaySSE(forward, ctrl, clientSignal) {
  const {readable,writable}=new TransformStream();
  const writer=writable.getWriter(),encoder=new TextEncoder();
  let reader,timeout,heartbeat,deadline,stage="headers",expired="",closed=false;
  const send=s=>writer.write(encoder.encode(s));
  const event=obj=>send("data: "+JSON.stringify(obj)+"\n\n");
  function clear(){
    clearTimeout(timeout);clearTimeout(deadline);clearInterval(heartbeat);
    clientSignal?.removeEventListener("abort",cancel);
  }
  function cancel(){
    if(closed)return;
    closed=true;clear();ctrl.abort();
    reader?.cancel().catch(()=>{});
    writer.abort().catch(()=>{});
  }
  function expire(kind){
    if(closed||expired)return;
    expired=kind;
    ctrl.abort();
    reader?.cancel().catch(()=>{});
  }
  function arm(phase,ms){
    stage=phase;clearTimeout(timeout);
    timeout=setTimeout(()=>expire(phase),ms);
  }
  function check(){
    if(expired||closed)throw Error("stopped");
  }
  async function pump(){
    try{
      await send(": connected\n\n");
      check();
      let writing=false;
      heartbeat=setInterval(()=>{
        if(writing||closed)return;
        writing=true;
        send(": keep-alive\n\n").catch(cancel).finally(()=>{writing=false});
      },10000);
      deadline=setTimeout(()=>expire("total"),240000);
      arm("headers",120000);
      const res=await forward();
      check();
      const ct=(res.headers.get("content-type")||"").toLowerCase();
      if(!res.ok){
        const status=res.status>=400?res.status:502;
        const retry=Number(res.headers.get("Retry-After"));
        let message=res.status<400?"上游返回重定向，已拒绝跟随":"上游接口报错";
        if(status>=500||!ct.includes("json"))res.body?.cancel().catch(()=>{});
        else {
          const obj=await res.json().catch(()=>null);
          check();
          const detail=obj?.error?.message||obj?.message;
          if(typeof detail==="string"&&!/<[a-z!]/i.test(detail))message=snippet(detail);
        }
        await event({error:{message,status,stage:"upstream",retryAfter:retry>0?retry:0}});
        return;
      }
      if(!res.body||!ct.includes("text/event-stream")){
        arm("body",120000);
        const obj=await res.json().catch(()=>null);
        check();
        if(!obj?.choices?.length&&!obj?.error){
          await event({error:{status:502,stage:"format",message:"上游未返回有效模型数据"}});
          return;
        }
        await event(obj);
        await send("data: [DONE]\n\n");
        return;
      }
      reader=res.body.getReader();
      const decoder=new TextDecoder();
      let buffer="",started=false;
      arm("first",120000);
      for(;;){
        const {value,done}=await reader.read();
        check();
        buffer+=decoder.decode(value,{stream:!done});
        const lines=buffer.split("\n");
        buffer=done?"":lines.pop();
        if(buffer.length>4194304)throw Error("frame");
        for(const line of lines){
          const clean=line.trim();
          if(!clean.startsWith("data:"))continue;
          const data=clean.slice(5).trim();
          if(!data)continue;
          if(!started){stage="idle";started=true}
          arm("idle",90000);
          await send("data: "+data+"\n\n");
          if(data==="[DONE]")return;
        }
        if(done)return;
      }
    }catch{
      if(!closed)await event({error:{
        status:expired?504:502,stage:expired||stage,
        message:expired?"代理等待上游超时":"上游连接中断"
      }}).catch(()=>{});
    }finally{
      clear();
      if(!closed){
        closed=true;
        reader?.cancel().catch(()=>{});
        await writer.close().catch(()=>{});
      }
    }
  }
  writer.closed.catch(cancel);
  if(clientSignal?.aborted)cancel();
  else {
    clientSignal?.addEventListener("abort",cancel,{once:true});
    pump().catch(cancel);
  }
  return new Response(readable,{headers:{
    "Content-Type":"text/event-stream; charset=utf-8",
    "Cache-Control":"no-store, no-transform",
    "X-Accel-Buffering":"no"
  }});
}

async function onRequestPost({ request }) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (arr.length >= LIMIT) return json({ error: { message: "请求太频繁，请稍后再试" } }, 429);
  arr.push(now); hits.set(ip, arr);

  let body;
  try { body = await request.json(); } catch { return json({ error: { message: "请求体不是 JSON" } }, 400); }
  const { baseUrl, model, key, messages } = body || {};
  const wantStream = body?.stream === true;
  const maxTokens = Math.min(Math.max(parseInt(body?.max_tokens) || 600, 1), 393216);
  const temperature = typeof body?.temperature === "number"
    ? Math.min(Math.max(body.temperature, 0), 2) : 0.25;
  if (!baseUrl || !model || !key || !Array.isArray(messages) || !messages.length)
    return json({ error: { message: "缺少 baseUrl/model/key/messages" } }, 400);
  if (String(key).length > 300 || String(model).length > 100 || messages.length > 10)
    return json({ error: { message: "参数过长" } }, 400);
  const promptChars = messages.reduce((n, m) => n + String(m?.content || "").length, 0);
  if (promptChars > 30000) return json({ error: { message: "提示词过长" } }, 400);

  let url;
  try { url = new URL(String(baseUrl).replace(/\/$/, "") + "/chat/completions"); }
  catch { return json({ error: { message: "baseUrl 不合法" } }, 400); }
  if (url.protocol !== "https:" || isPrivateHost(url.hostname))
    return json({ error: { message: "只允许公网 https 接口" } }, 400);

  const ctrl = new AbortController();
  const forward=()=>fetch(url.toString(), {
      method: "POST",
      // v2.12.1：不能用 redirect:"error"——本站 Pages 兼容日期早于 2026-12-22 时
      // Workers 构造 Request 即抛 TypeError，请求根本发不到上游（线上全量 502）。
      // 改 manual 手动拦截 3xx，同样拒绝跟随、防 Authorization 带到未校验主机。
      redirect: "manual",
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + key,
        "Accept": wantStream ? "text/event-stream" : "application/json",
      },
      body: JSON.stringify(Object.assign({ model, messages, temperature, max_tokens: maxTokens, stream: wantStream },
          // OpenRouter reasoning 抑制参数透传（白名单校验，防任意字段注入）
          (body?.reasoning && ["low","medium","high"].includes(body.reasoning.effort))
            ? { reasoning: { effort: body.reasoning.effort, exclude: body.reasoning.exclude === true }, enable_thinking: false } : {})),
    });
  if(body.relay==="sse-v1")return relaySSE(forward,ctrl,request.signal);
  let timer = setTimeout(() => ctrl.abort(), wantStream ? FIRST_BYTE_MS : NONSTREAM_MS);
  const armIdle = () => { // 流式：每收到一块数据重置空闲计时
    clearTimeout(timer);
    timer = setTimeout(() => ctrl.abort(), STREAM_IDLE_MS);
  };
  try {
    const res = await forward();
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      clearTimeout(timer);
      try { await res.body?.cancel(); } catch {}
      return upstreamError(res.status, "", "上游返回重定向，已拒绝跟随");
    }
    const ct = (res.headers.get("Content-Type") || "").toLowerCase();
    if (wantStream && res.ok && res.body && ct.includes("text/event-stream")) {
      armIdle();
      const passthrough = new TransformStream({
        transform(chunk, controller) { armIdle(); controller.enqueue(chunk); },
        flush() { clearTimeout(timer); },
      });
      return new Response(res.body.pipeThrough(passthrough), {
        status: 200,
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache",
          "X-Accel-Buffering": "no",
        },
      });
    }
    const text = await res.text();
    clearTimeout(timer);
    if (!res.ok) { const r=upstreamError(res.status, text, "上游接口报错"); const ra=res.headers.get("Retry-After"); if(ra) r.headers.set("Retry-After",ra); return r; }
    // 上游忽略 stream 直接回 JSON，或非流式正常响应：校验是 JSON 才透传
    try { JSON.parse(text); }
    catch { return upstreamError(res.status, text, "上游返回的不是 JSON（可能是网关错误页）"); }
    return new Response(text, {
      status: res.status,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  } catch (e) {
    clearTimeout(timer);
    const timedOut = e.name === "AbortError";
    return json({
      error: {
        message: timedOut
          ? "上游超时：模型长时间无响应（推理型模型较慢），请重试或换快模型"
          : "转发失败：" + e.message,
        upstream_status: timedOut ? 504 : 502,
      },
    }, timedOut ? 504 : 502);
  }
}

async function onRequestGet() {
  return json({ ok: true, service: "dengmi-llm-proxy", usage: "POST {baseUrl, model, key, messages, stream?}" });
}

// POST /api/knowledge. Fixed service and fields. No BYOK forwarding or free-text results.
const topics={
  "数学家":"Q170790","物理学家":"Q169470","化学家":"Q593644",
  "诗人":"Q49757","作家":"Q36180","画家":"Q1028181",
  "电影":"Q11424","城市":"Q515"
};
const traffic=new Map();
const qid=x=>typeof x==="string"&&/^Q[1-9]\d{0,11}$/.test(x);
const zh=["zh-hans","zh-cn","zh","zh-hant","zh-tw"];
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{
  "Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"
}});
async function queryWiki(params,signal){
  const url=new URL("https://www.wikidata.org/w/api.php");
  url.search=new URLSearchParams({...params,format:"json",maxlag:"5"}).toString();
  const r=await fetch(url,{signal,redirect:"error",headers:{
    Accept:"application/json","User-Agent":"XihanDengmi/4.2 (https://github.com/guohs1/xihan-dengmi)"
  }});
  if(!r.ok||!r.body)throw Error("source unavailable");
  const reader=r.body.getReader(),decoder=new TextDecoder();
  let size=0,text="";
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>3000000)throw Error("result too large");
      text+=decoder.decode(value,{stream:true});
    }
  }finally{reader.cancel().catch(()=>{});}
  const json=JSON.parse(text+decoder.decode());
  if(json.error)throw Error("bad response");
  return json;
}
function statements(item,prop,id){
  return (item.claims?.[prop]||[]).filter(s=>
    (s.rank==="preferred"||s.rank==="normal")&&s.mainsnak?.snaktype==="value"&&
    s.mainsnak.datavalue?.value?.id===id&&!s.qualifiers?.P582);
}
// Count explicit provenance only, never imported-from or retrieval dates alone.
// A reference pointer is not a second independently verified publication.
function cited(statement){
  for(const ref of statement.references||[]){
    if(ref.snaks?.P248?.some(x=>qid(x.datavalue?.value?.id)))return true;
    for(const s of ref.snaks?.P854||[]){
      try{
        const u=new URL(s.datavalue.value);
        if(u.protocol==="https:"&&!/(^|\.)(wikipedia|wikidata|wikimedia)\.org$/i.test(u.hostname))return true;
      }catch{}
    }
  }
  return false;
}
function selectWiki(entities,term,kind,ids,truncated){
  const profession=!["电影","城市"].includes(kind), matched=[];
  for(const id of ids){
    const item=entities[id];
    if(!item || item.id!==id || !zh.some(lang=>item.labels?.[lang]?.value===term))continue;
    if(profession&&!statements(item,"P31","Q5").length)continue;
    const claims=statements(item,profession?"P106":"P31",topics[kind]);
    if(claims.length)matched.push({id,referenced:claims.some(cited)});
  }
  if(truncated||matched.length>1)return {state:"ambiguous"};
  if(!matched.length)return {state:"missing"};
  return {state:matched[0].referenced?"cited":"uncited",id:matched[0].id};
}
async function knowledgePost({request}){
  const url=new URL(request.url), origin=request.headers.get("Origin");
  if(origin && origin!==url.origin)return reply({state:"rejected"},403);
  if(!/^application\/json\b/i.test(request.headers.get("Content-Type")||"")||
     Number(request.headers.get("Content-Length"))>240)return reply({state:"rejected"},400);
  let x;
  try{
    const raw=await request.text();
    if(raw.length>120)throw Error();
    x=JSON.parse(raw);
    if(!x||Object.keys(x).length!==2||typeof x.kind!=="string"||
      !Object.hasOwn(topics,x.kind)||typeof x.term!=="string"||
      !/^\p{Script=Han}{2,6}$/u.test(x.term))throw Error();
  }catch{return reply({state:"rejected"},400);}
  const ip=request.headers.get("CF-Connecting-IP")||"unknown",now=Date.now();
  for(const [key,row] of traffic)if(row.until<=now)traffic.delete(key);
  const row=traffic.get(ip)||{count:0,until:now+60000};
  if(++row.count>8 || traffic.size>=2500)return reply({state:"busy"},429);
  traffic.set(ip,row);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5200);
  const stop=()=>controller.abort();
  request.signal?.addEventListener("abort",stop,{once:true});
  try{
    const search=await queryWiki({action:"wbsearchentities",search:x.term,language:"zh",
      type:"item",limit:"4"},controller.signal);
    if(!Array.isArray(search.search))throw Error();
    const ids=[...new Set(search.search.map(t=>t.id).filter(qid))];
    if(!ids.length)return reply({state:"missing"});
    if(ids.length>3||search["search-continue"]!=null)return reply({state:"ambiguous"});
    const data=await queryWiki({action:"wbgetentities",ids:ids.join("|"),
      props:"labels|claims",languages:zh.join("|")},controller.signal);
    if(!data.entities || ids.some(id=>!data.entities[id]||data.entities[id].missing!==undefined))throw Error();
    return reply(selectWiki(data.entities,x.term,x.kind,ids,false));
  }catch{return reply({state:"unavailable"},503);}
  finally{clearTimeout(timer);request.signal?.removeEventListener("abort",stop);}
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/knowledge") {
      if(request.method==="POST")return knowledgePost({request});
      return reply({state:"rejected"},405);
    }
    if (url.pathname === "/api/llm") {
      if (request.method === "POST") return onRequestPost({request});
      if (request.method === "GET") return onRequestGet();
      return json({ error: { message: "method not allowed" } }, 405);
    }
    return env.ASSETS.fetch(request);
  },
};
