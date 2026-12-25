import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

/* ---------- 最小 DOM stub：让 app.js 在 Node 里跑起来 ---------- */
function makeEl(id) {
  return { id, innerHTML: "", outerHTML: "", textContent: "", value: "", hidden: false, checked: false,
    style: {}, dataset: {}, files: null,
    classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    querySelectorAll() { return []; }, querySelector() { return null; }, addEventListener() {},
    click() {}, remove() {}, closest() { return null; }, scrollIntoView() {},
    setAttribute() {}, getAttribute() { return null; } };
}
const els = new Map();
const getEl = (id) => { if (!els.has(id)) els.set(id, makeEl(id)); return els.get(id); };
const document = { title: "", getElementById: getEl, querySelectorAll() { return []; },
  querySelector() { return null; }, addEventListener() {}, createElement: (t) => makeEl(t), body: makeEl("body") };
const mem = {};
const localStorage = { getItem: (k) => (Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
const listeners = {};
const location = { hash: "#/" };
const windowObj = { addEventListener(t, fn) { (listeners[t] = listeners[t] || []).push(fn); },
  scrollTo() {}, localStorage, location, document };
function fetchStub(p) {
  const clean = String(p).split("?")[0].replace(/^\.\//, "");
  const file = path.join(ROOT, clean);
  if (!fs.existsSync(file))
    return Promise.resolve({ ok: false, status: 404, json: () => Promise.reject(new Error("404")) });
  const text = fs.readFileSync(file, "utf8");
  return Promise.resolve({ ok: true, status: 200,
    json: () => Promise.resolve(JSON.parse(text)), text: () => Promise.resolve(text) });
}
const ctx = vm.createContext({ window: windowObj, document, localStorage, location, navigator: {},
  fetch: fetchStub, performance, setTimeout, clearTimeout, console, URLSearchParams, URL, Blob,
  TextDecoder, TextEncoder, Promise, Math, Date, JSON, RegExp });
vm.runInContext(fs.readFileSync(path.join(ROOT, "data.js"), "utf8"), ctx, { filename: "data.js" });
vm.runInContext(fs.readFileSync(path.join(ROOT, "coach.js"),"utf8"),ctx,{filename:"coach.js"});
const html=fs.readFileSync(path.join(ROOT,"index.html"),"utf8");
for(const [,file] of html.matchAll(/<script src="(core\/[\w-]+\.js)\?/g)) {
  vm.runInContext(fs.readFileSync(path.join(ROOT,file),"utf8"),ctx,{filename:file});
}
vm.runInContext(fs.readFileSync(path.join(ROOT, "app.js"), "utf8"), ctx, { filename: "app.js" });
const L = ctx.window.DengmiLearn;
export {ctx, L, getEl, mem, listeners, location, fetchStub};
