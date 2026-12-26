import {readFileSync,writeFileSync} from "node:fs";
const file = new URL("./_worker.js",import.meta.url);
const source = readFileSync(new URL("./functions/api/llm.js",import.meta.url),"utf8").replaceAll("\r\n","\n");
const research=readFileSync(new URL("./functions/api/knowledge.js",import.meta.url),"utf8").replaceAll("\r\n","\n").replace("export async function onRequestPost","async function knowledgePost");
const worker = "// Generated via node build_worker.mjs from functions/api/. Do not edit directly.\n" + source.replaceAll("export async function","async function") + "\n" + research + `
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
`;
if (process.argv.includes("--check")) {
  if (readFileSync(file,"utf8").replaceAll("\r\n","\n")!==worker) throw Error("Run node build_worker.mjs");
} else writeFileSync(file,worker);
