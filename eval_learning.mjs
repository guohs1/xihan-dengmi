#!/usr/bin/env node
/* 经验库方法推荐评测（开发工具，不参与运行时；Node 18+）
   用法：node eval_learning.mjs
   口径：
   A. 样本内留一法：拿经验库自身当考题，逐条把该条对线索规律/谜目先验的贡献减掉
      （leave-one-out），用于观察“开/关学习加权”的差异；属于样本内回归指标。
   B. 5 折分层留出法：按主法分层轮转，测试题完全不进入训练集；
      再分别剔除“同面/互含/字重合≥60%”与“共享任一 2 字词组”的同源近似题，
      避免同源题泄漏抬高结果。
   输出：top1（任一标注方法命中）、top1主法（标注的首法命中）、top3。
*/
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const norm = (s) => String(s || "").replace(/[\s，。、·・；：！？,.!?;:""''（）()]/g, "").trim();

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
vm.runInContext(fs.readFileSync(path.join(ROOT, "app.js"), "utf8"), ctx, { filename: "app.js" });
const L = ctx.window.DengmiLearn;
const extra = JSON.parse(fs.readFileSync(path.join(ROOT, "data/extra.json"), "utf8"));

/* ---------- 同源近似判定 ---------- */
function grams(s) { const out = new Set(); for (let i = 0; i + 1 < s.length; i++) out.add(s.slice(i, i + 2)); return out; }
function overlapRatio(a, b) {
  const A = new Set(norm(a).split("")), B = new Set(norm(b).split(""));
  let inter = 0; A.forEach((c) => { if (B.has(c)) inter++; });
  return inter / Math.max(1, Math.min(A.size, B.size));
}
function familyOf(test, trainFaces) {
  const t = norm(test);
  let loose = false, strict = false;
  for (const f of trainFaces) {
    const u = norm(f);
    if (u === t || (t.length >= 2 && u.includes(t)) || (u.length >= 2 && t.includes(u)) ||
        overlapRatio(t, u) >= 0.6) { loose = true; strict = true; break; }
    const g1 = grams(t), g2 = grams(u);
    let shared = false; g1.forEach((g) => { if (g2.has(g)) shared = true; });
    if (shared) strict = true;
  }
  return { loose, strict };
}

/* ---------- 数据 ---------- */
const corpus = (await L.load()).items.map((x) => ({
  face: x.face, cat: x.cat, answer: x.answer, methods: x.methods || [],
  explain: x.explain || "", source: x.source || "", id: x.id
}));
const usable = corpus.filter((x) => x.methods.length);
console.log(`经验库条目 ${corpus.length}，有方法标注 ${usable.length} 条\n`);

/* A. 样本内留一法 */
const aOn = L.replay(L.build(corpus, [], true), extra);
const aOff = L.replay(L.build(corpus, [], false), extra);
console.log("[A] 样本内留一法（同一批题；只切换学习加权开/关）");
console.log(`  学习开：n=${aOn.n} top1=${aOn.top1}% top1主法=${aOn.top1Primary}% top3=${aOn.top3}%`);
console.log(`  学习关：n=${aOff.n} top1=${aOff.top1}% top1主法=${aOff.top1Primary}% top3=${aOff.top3}%\n`);

/* B. 5 折分层留出法 */
const folds = Array.from({ length: 5 }, () => []);
const byMethod = {};
usable.forEach((x) => { (byMethod[x.methods[0]] = byMethod[x.methods[0]] || []).push(x); });
Object.keys(byMethod).sort().forEach((m) => {
  byMethod[m].sort((a, b) => a.face.localeCompare(b.face, "zh"))
    .forEach((x, i) => folds[i % 5].push(x));
});
function evalHoldout(filterFn) {
  const agg = { on: { n: 0, t1: 0, t1p: 0, t3: 0 }, off: { n: 0, t1: 0, t1p: 0, t3: 0 }, purged: 0 };
  folds.forEach((testAll, fi) => {
    const train = folds.filter((_, j) => j !== fi).flat();
    const trainFaces = train.map((y) => y.face);
    const test = testAll.filter((x) => filterFn(familyOf(x.face, trainFaces)));
    agg.purged += testAll.length - test.length;
    if (!test.length) return;
    const e = { corr: extra.corr, signals: extra.signals, cases: extra.cases };
    const on = L.replay(L.build(train, [], true), e, { items: test, holdout: true });
    const off = L.replay(L.build(train, [], false), e, { items: test, holdout: true });
    agg.on.n += on.n; agg.on.t1 += Math.round(on.top1 * on.n / 100);
    agg.on.t1p += Math.round(on.top1Primary * on.n / 100); agg.on.t3 += Math.round(on.top3 * on.n / 100);
    agg.off.n += off.n; agg.off.t1 += Math.round(off.top1 * off.n / 100);
    agg.off.t1p += Math.round(off.top1Primary * off.n / 100); agg.off.t3 += Math.round(off.top3 * off.n / 100);
  });
  const p = (x, n) => (n ? Math.round(x * 100 / n) : 0);
  return { n: agg.on.n, purged: agg.purged,
    on: { t1: p(agg.on.t1, agg.on.n), t1p: p(agg.on.t1p, agg.on.n), t3: p(agg.on.t3, agg.on.n) },
    off: { t1: p(agg.off.t1, agg.off.n), t1p: p(agg.off.t1p, agg.off.n), t3: p(agg.off.t3, agg.off.n) } };
}
function show(label, r) {
  console.log(`  ${label}：n=${r.n}（剔除 ${r.purged}）`);
  console.log(`    学习开 top1=${r.on.t1}% top1主法=${r.on.t1p}% top3=${r.on.t3}%`);
  console.log(`    学习关 top1=${r.off.t1}% top1主法=${r.off.t1p}% top3=${r.off.t3}%`);
}
console.log("[B] 5 折分层留出法（测试题不进入训练集）");
show("不设同源过滤", evalHoldout(() => true));
show("剔除同面/互含/字重合≥60%", evalHoldout((f) => !f.loose));
show("再剔除共享任一 2 字词组", evalHoldout((f) => !f.strict));

const hist = {};
usable.forEach((x) => { hist[x.methods[0]] = (hist[x.methods[0]] || 0) + 1; });
console.log("\n[C] 主法分布（样本小，百分比粒度约 15%；仅作方向性参考）");
console.log("  " + Object.keys(hist).sort((a, b) => hist[b] - hist[a]).map((m) => `${m}:${hist[m]}`).join("  "));
