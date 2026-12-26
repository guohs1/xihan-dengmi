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

export async function onRequestPost({ request }) {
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

export async function onRequestGet() {
  return json({ ok: true, service: "dengmi-llm-proxy", usage: "POST {baseUrl, model, key, messages, stream?}" });
}
