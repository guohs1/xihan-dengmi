// Generated via node build_worker.mjs from functions/api/llm.js. Do not edit directly.
/* Cloudflare Pages Function: POST /api/llm
   BYOK 代理：用户自带 Key，只过路转发给模型厂商，不落盘、不记录 Key。
   基本防护：仅 https、拦截内网地址、参数校验、单 IP 内存限流（尽力而为）。
   v2.3.0：支持 stream:true 透传 SSE（边生成边回，避免推理模型慢导致整段超时 502）；
   超时分首字（55s 无响应头）与流式空闲（45s 无新数据）两段；
   上游非 JSON / 5xx 时把上游状态码与响应摘要带回前端，不再吞成笼统错误。 */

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
  const sn = snippet(text);
  const code = status >= 400 && status <= 599 ? status : 502;
  return json({
    error: {
      message: (note || "上游接口返回异常") + "（HTTP " + status + "）" + (sn ? "：" + sn : ""),
      upstream_status: status,
      upstream_snippet: sn,
    },
  }, code);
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
  let timer = setTimeout(() => ctrl.abort(), wantStream ? FIRST_BYTE_MS : NONSTREAM_MS);
  const armIdle = () => { // 流式：每收到一块数据重置空闲计时
    clearTimeout(timer);
    timer = setTimeout(() => ctrl.abort(), STREAM_IDLE_MS);
  };
  try {
    const res = await fetch(url.toString(), {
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/llm") {
      if (request.method === "POST") return onRequestPost({request});
      if (request.method === "GET") return onRequestGet();
      return json({ error: { message: "method not allowed" } }, 405);
    }
    return env.ASSETS.fetch(request);
  },
};
