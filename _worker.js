/* Pages advanced mode worker: /api/llm -> BYOK proxy, else static assets.
   Generated from functions/api/llm.js for Direct Upload deployment. */
/* Cloudflare Pages Function: POST /api/llm
   BYOK 代理：用户自带 Key，只过路转发给模型厂商，不落盘、不记录 Key。
   基本防护：仅 https、拦截内网地址、参数校验、单 IP 内存限流（尽力而为）、超时。 */

const hits = new Map(); // ip -> [timestamps]（单实例内存，冷启动即清）
const LIMIT = 20, WINDOW_MS = 60_000;

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status, headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}
function isPrivateHost(host) {
  return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[::1\]|0\.)/.test(host)
    || host.endsWith(".local") || host.endsWith(".internal");
}

async function onRequestPost(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (arr.length >= LIMIT) return json({ error: { message: "请求太频繁，请稍后再试" } }, 429);
  arr.push(now); hits.set(ip, arr);

  let body;
  try { body = await request.json(); } catch { return json({ error: { message: "请求体不是 JSON" } }, 400); }
  const { baseUrl, model, key, messages } = body || {};
  const maxTokens = Math.min(Math.max(parseInt(body?.max_tokens) || 600, 1), 2000);
  if (!baseUrl || !model || !key || !Array.isArray(messages) || !messages.length)
    return json({ error: { message: "缺少 baseUrl/model/key/messages" } }, 400);
  if (String(key).length > 300 || String(model).length > 100 || messages.length > 10)
    return json({ error: { message: "参数过长" } }, 400);

  let url;
  try { url = new URL(String(baseUrl).replace(/\/$/, "") + "/chat/completions"); }
  catch { return json({ error: { message: "baseUrl 不合法" } }, 400); }
  if (url.protocol !== "https:" || isPrivateHost(url.hostname))
    return json({ error: { message: "只允许公网 https 接口" } }, 400);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60_000);
  try {
    const res = await fetch(url.toString(), {
      method: "POST",
      signal: ctrl.signal,
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
      body: JSON.stringify({ model, messages, temperature: 0.8, max_tokens: maxTokens }),
    });
    const text = await res.text();
    return new Response(text, {
      status: res.status,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  } catch (e) {
    return json({ error: { message: "转发失败：" + (e.name === "AbortError" ? "超时" : e.message) } }, 502);
  } finally { clearTimeout(timer); }
}

async function onRequestGet() {
  return json({ ok: true, service: "dengmi-llm-proxy", usage: "POST {baseUrl, model, key, messages}" });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/llm") {
      if (request.method === "POST") return onRequestPost(request);
      if (request.method === "GET") return onRequestGet();
      return json({ error: { message: "method not allowed" } }, 405);
    }
    return env.ASSETS.fetch(request);
  },
};
