/* 溪寒灯谜 v2.4.3 — AI 解谜助手：方法库 / 大题库（字谜+歇后语分片懒加载）/ 汉字离线校验
方法数据 window.DENGMI_DATA（build_data.py）；大题库 data/*.json 分片（build_bigdata.py 按需 fetch）。无闯关计分。 */
(function () {
"use strict";
var D = window.DENGMI_DATA;
var unitById = {}, methodClass = {};
D.units.forEach(function (u) { unitById[u.id] = u;});
D.classes.forEach(function (c) { c.methods.forEach(function (m) { methodClass[m] = c;});});
var app = document.getElementById("app");

function esc(s) { return String(s == null? "": s).replace(/[&<>"']/g, function (c) {
return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c];});}
function store(k, v) {
try { if (v === undefined) { var s = localStorage.getItem(k); return s? JSON.parse(s): null;}
localStorage.setItem(k, JSON.stringify(v));} catch (e) { return null;}
}
function methodName(id) { var u = unitById[id]; return u? u.title.replace(/^\d+\./, ""): id;}
function tags(ids) { return (ids || []).map(function (id) {
return '<a class="tag" href="#/unit/' + id + '">' + esc(methodName(id)) + "</a>";}).join("");}
function crumb(parts) {
return '<div class="crumb"><a href="#/">首页</a>' + parts.map(function (p) {
return " / " + (p[1]? '<a href="' + p[1] + '">' + esc(p[0]) + "</a>": esc(p[0]));}).join("") + "</div>";
}
function setTitle(t) { document.title = t + " · 溪寒灯谜";}
function navOn(k) { document.querySelectorAll("[data-nav]").forEach(function (a) {
a.classList.toggle("on", a.getAttribute("data-nav") === k);});}
function norm(s) { return String(s || "").replace(/[\s，。、·・；：！？,.!?;:""''（）()]/g, "").trim();}

/* ================= 大数据分片懒加载（v2.1.1） =================
   字谜 27,415 / 歇后语 14,032 / 汉字 16,863 分片存放，首屏不加载；
   解谜检索/题库搜索时并行 fetch 全部分片，题库浏览只取当前页所在分片。
   SW 运行时缓存，取过一次后离线可用。 */
var VER = "2.4.3";
var _fetchCache = {}, _bigCache = {}, _hanziMap = null;
function fetchJSON(path) {
  if (!_fetchCache[path]) {
    _fetchCache[path] = fetch(path + "?v=" + VER).then(function (res) {
      if (!res.ok) throw new Error(path + " 加载失败（HTTP " + res.status + "）");
      return res.json();
    });
  }
  return _fetchCache[path];
}
function loadMeta() { return fetchJSON("data/meta.json"); }
function loadExtra() { return fetchJSON("data/extra.json"); }
function loadKind(kind) {
  if (!_bigCache[kind]) {
    _bigCache[kind] = loadMeta().then(function (meta) {
      return Promise.all(meta.shards[kind].map(function (name) {
        return fetchJSON("data/" + name);
      })).then(function (parts) {
        var items = [];
        parts.forEach(function (part) { items = items.concat(part.items); });
        if (kind === "riddles" || kind === "xiehouyu")
          items.forEach(function (it) { it.push(norm(it[0])); });
        return items;
      });
    });
  }
  return _bigCache[kind];
}
function loadHanzi() {
  if (!_bigCache.hanziObj) {
    _bigCache.hanziObj = loadKind("hanzi").then(function (items) {
      var map = {};
      items.forEach(function (it) { map[it[0]] = it; });
      _hanziMap = map;
      return { list: items, map: map };
    });
  }
  return _bigCache.hanziObj;
}
var STATUS_LABEL = { user_key: "用户给定", inferred: "推断", review: "待核候选" };
function strokeNeedOf(cat) {
  var m = String(cat || "").match(/(\d+)\s*笔/);
  if (m) return +m[1];
  m = String(cat || "").match(/([一二三四五六七八九十]+)\s*笔/);
  if (!m) return 0;
  var num = { "一":1,"二":2,"三":3,"四":4,"五":5,"六":6,"七":7,"八":8,"九":9 };
  var t = m[1];
  if (t === "十") return 10;
  if (t.indexOf("十") === 0) return 10 + (num[t[1]] || 0);
  if (t.indexOf("十") > 0) return (num[t[0]] || 1) * 10 + (num[t[2]] || 0);
  return num[t] || 0;
}
function decompParts(decomp) {
  return String(decomp || "").split("").filter(function (c) {
    return "⿰⿱⿲⿳⿴⿵⿶⿷⿸⿹⿺⿻？?".indexOf(c) < 0;
  });
}
function plainPinyin(py) {
  return String(py || "").toLowerCase().normalize("NFD")
    .replace(/[̀-ͯ]/g, "").replace(/ü/g, "u").replace(/ɡ/g, "g");
}
/* 对应表线索命中：多字词优先，单字对应只作线索（限量展示） */
function corrHits(face, extra) {
  if (!extra) return [];
  var hits = extra.corr.filter(function (e) { return face.indexOf(e.w) >= 0; });
  var multi = hits.filter(function (e) { return e.w.length >= 2; }).slice(0, 10);
  var single = hits.filter(function (e) { return e.w.length < 2; }).slice(0, 6);
  return multi.concat(single).slice(0, 12);
}
/* 手册01 迁移信号命中 */
function signalHits(face, cat, extra) {
  if (!extra) return [];
  var out = [];
  extra.signals.forEach(function (sig) {
    var hay = sig.scope === "cat" ? String(cat || "") : face;
    var hit = sig.words.filter(function (w) { return hay.indexOf(w) >= 0; });
    if (sig.scope === "cat" && /(\d+|[一二三四五六七八九十]+)\s*笔|功能二|冠性别/.test(cat || "") && !hit.length)
      hit = ["谜目格式"];
    if (hit.length) out.push({ sig: sig, words: hit });
  });
  return out;
}


/* ================= 检索内核（“已学会的经验”） ================= */
/* 从整句输入里拆出谜目与谜面：如“千里牵念情先往 15笔字”“航天员乘飞船，直入太空（7笔字）” */
function parseQuery(raw, catInput) {
var q = String(raw || "").trim(), cat = String(catInput || "").trim();
var m = q.match(/(\d+\s*笔字|打一字|打二字|打三字|打四字|打一成语|打一地名|打一人名|打一人物|打一歌曲|打一动物|打一植物|打一诗词|打一物|谜目[:：]?\s*\S+|[二三四五]字[^\s，。]{1,8}$)/);
if (m) {
if (!cat) cat = m[1].replace(/^谜目[:：]?\s*/, "").replace(/\s/g, "");
q = q.replace(m[0], " ");
}
q = q.replace(/^(谜面|题目)[:：]\s*/, "").replace(/[（(]\s*[）)]/g, " ").trim();
return { face: q, cat: cat};
}
/* 非字面线索词（方法论描述语，不拿来扫谜面） */
var META_CUES = { "无标记词": 1, "对应系统词": 1, "引文残句": 1, "典故名": 1, "典故事": 1,
"虚词顿读": 1, "顿读分段": 1, "双线索并列": 1, "多线索并列": 1};
/* 线索词命中 → 候选方法推荐（含理由）。返回 [{id,score,reasons[]}] 降序 */
function recommendMethods(face, cat, extra, corr, signals) {
var f = norm(face), out = {};
function add(id, score, reason) {
if (!out[id]) out[id] = { id: id, score: 0, reasons: []};
out[id].score += score;
if (out[id].reasons.indexOf(reason) < 0) out[id].reasons.push(reason);
}
D.units.forEach(function (u) {
if (!u.io) return;
u.io.cueWords.forEach(function (w) {
if (META_CUES[w] ||!w) return;
if (f.indexOf(w) >= 0) add(u.id, w.length >= 2? 3 + w.length: 1.2,
"谜面含线索词「" + w + "」");
});
});
/* 结构先验：谜目与面形特征 */
if (cat && /笔/.test(cat)) add("m37", 4, "谜目限定笔画（" + cat + "），运算法管笔画增减");
if (cat === "打一字" || /\d+笔字/.test(cat || "")) {
add("m01", 1.5, "打一字多靠部件拼合（积木法）");
add("m08", 1, "打一字常含方位关系（方位法）");
add("m02", 0.8, "打一字常见加字成字");
add("m03", 0.8, "打一字常见减字成字");
}
if (/[一二三四五六七八九十百千万亿\d]/.test(f)) add("m37", 1.5, "谜面含数字，可能涉及笔画/数量运算");
if (/(.)\1/.test(f)) add("m17", 1, "谜面有叠字，可能归纳共同特征");
if (cat && /功能二|冠性别/.test(cat)) add("m30", 3, "谜目含格式条件（" + cat + "），须当作必须满足的条件核对");
(signals || []).forEach(function (sh) {
  sh.sig.methods.forEach(function (id) {
    add(id, 2.5, "迁移信号「" + sh.words.join("/") + "」→" + sh.sig.op.split("：")[0]);
  });
});
(corr || []).forEach(function (e) {
  e.m.forEach(function (id) {
    add(id, e.w.length >= 2 ? 3 : 1.2, "对应表命中「" + e.w + "」（" + e.k + "）");
  });
});
var huiyiHint = /会意/.test(face) || /会意/.test(cat || "");
return Object.keys(out).map(function (k) {
  var r = out[k], cls = methodClass[r.id];
  if (!huiyiHint && cls && cls.id === "tax-huiyi") {
    r.score = Math.round(r.score * 5) / 10;
    r.reasons.push("题目未提示会意，会意放最后（u46）");
  }
  return r;
}).sort(function (a, b) { return b.score - a.score;}).slice(0, 6);
}
function bigrams(s) { var r = {}; for (var i = 0; i + 1 < s.length; i++) r[s.slice(i, i + 2)] = 1; return r;}
/* 题库相似例谜：同题/子串/字重合/双字组重合/同谜目/同推荐方法 加权排序 */
function similarRiddles(face, cat, methodIds, limit) {
var f = norm(face); if (!f) return [];
var fSet = {}, fBi = bigrams(f);
f.split("").forEach(function (c) { fSet[c] = 1;});
var scored = D.riddles.map(function (r) {
var rf = norm(r.face), score = 0, why = [];
if (rf === f) { score += 100; why.push("题库原题");}
else if (rf.indexOf(f) >= 0 || f.indexOf(rf) >= 0) { score += 55; why.push("谜面互含");}
var inter = 0; rf.split("").forEach(function (c) { if (fSet[c]) inter++;});
var ratio = inter / Math.max(1, Math.min(f.length, rf.length));
if (ratio > 0) { score += ratio * 26; if (ratio >= 0.4) why.push("用字重合" + Math.round(ratio * 100) + "%");}
var rBi = bigrams(rf), bi = 0;
Object.keys(rBi).forEach(function (b) { if (fBi[b]) bi++;});
if (bi) { score += bi * 7; why.push("共同词组×" + bi);}
if (cat && r.category === cat) { score += 10; why.push("同谜目");}
var mHit = r.methods.filter(function (m) { return (methodIds || []).indexOf(m) >= 0;});
if (mHit.length) { score += mHit.length * 13; why.push("同推荐方法：" + mHit.map(methodName).join("、"));}
return { r: r, score: Math.round(score * 10) / 10, why: why};
}).filter(function (x) { return x.score >= 8;});
scored.sort(function (a, b) { return b.score - a.score;});
return scored.slice(0, limit || 8);
}
function searchUnits(kw) {
kw = String(kw || "").trim(); if (!kw) return [];
return D.units.filter(function (u) {
var hay = u.title + u.summary + u.section + u.points.join(" ") +
(u.io? u.io.cueWords.join(" ") + u.io.operation + u.io.input + u.io.output: "");
return hay.indexOf(kw) >= 0;
});
}

/* 大题库相似检索：原例谜 + CC-Riddle 字谜 + 歇后语 + 手册29例，统一打分排序。
   原题命中（score>=100）全部保留并直接给谜底+来源；待核例只给候选并标注。 */
function scoreFace(f, fSet, fBi, rf) {
  var score = 0, why = [];
  if (rf === f) { score += 100; why.push("原题命中"); }
  else if (rf.indexOf(f) >= 0 || f.indexOf(rf) >= 0) { score += 55; why.push("谜面互含"); }
  var inter = 0, seen = {};
  rf.split("").forEach(function (c) { if (fSet[c] && !seen[c]) { seen[c] = 1; inter++; } });
  var ratio = inter / Math.max(1, Math.min(f.length, rf.length));
  if (ratio > 0) { score += ratio * 26; if (ratio >= 0.4) why.push("用字重合" + Math.round(ratio * 100) + "%"); }
  if (score < 7 && ratio < 0.25) return { score: score, why: why };
  var bi = 0, rBi = bigrams(rf);
  Object.keys(rBi).forEach(function (b) { if (fBi[b]) bi++; });
  if (bi) { score += bi * 7; why.push("共同词组×" + bi); }
  return { score: score, why: why };
}
function bigSimilar(face, cat, methodIds, extra, big) {
  var f = norm(face); if (!f) return [];
  var fSet = {}, fBi = bigrams(f);
  f.split("").forEach(function (c) { fSet[c] = 1; });
  var out = similarRiddles(face, cat, methodIds, 50).map(function (x) {
    return { face: x.r.face, cat: x.r.category, answer: x.r.answer, methods: x.r.methods,
      explain: x.r.explain, source: "站内例谜 · " + x.r.source, kind: "例谜",
      score: x.score, why: x.why };
  });
  (big.riddles || []).forEach(function (it) {
    var sc = scoreFace(f, fSet, fBi, it[3] || norm(it[0]));
    if (sc.score < 14) return;
    if (cat && /笔字|打一字/.test(cat)) sc.score += 6;
    out.push({ face: it[0], cat: "打一字", answer: it[1], methods: [], explain: "",
      source: "CC-Riddle 字谜 · " + (it[2] === "h" ? "human（人工）" : "gen（生成）"),
      kind: "字谜", score: Math.round(sc.score * 10) / 10, why: sc.why });
  });
  (big.xiehouyu || []).forEach(function (it) {
    var sc = scoreFace(f, fSet, fBi, it[2] || norm(it[0]));
    if (sc.score < 14) return;
    out.push({ face: it[0], cat: "歇后语", answer: it[1], methods: [], explain: "",
      source: "chinese-xinhua 歇后语", kind: "歇后语",
      score: Math.round(sc.score * 10) / 10, why: sc.why });
  });
  if (extra) extra.cases.forEach(function (c) {
    var sc = scoreFace(f, fSet, fBi, norm(c.clue));
    if (sc.score < 14) return;
    if (cat && c.target === cat) sc.score += 10;
    out.push({ face: c.clue, cat: c.target,
      answer: c.answer || c.candidate || "", candidate: !c.answer,
      methods: [], methodNames: c.methods, explain: c.explanation, note: c.note,
      source: "手册01 例谜 · " + STATUS_LABEL[c.status], kind: "手册例谜", status: c.status,
      score: Math.round(sc.score * 10) / 10, why: sc.why });
  });
  out.sort(function (a, b) { return b.score - a.score; });
  var exacts = out.filter(function (x) { return x.score >= 100; });
  var rest = out.filter(function (x) { return x.score < 100; }).slice(0, Math.max(0, 10 - exacts.length));
  return exacts.concat(rest);
}
function simRow(x) {
  var ans = esc(x.answer) + (x.candidate ? "（待核候选，非确解）" : "");
  return "<tr><td><b>" + esc(x.face) + "</b>" +
    (x.why && x.why.length ? '<div class="meta">' + esc(x.why.join("；")) + "</div>" : "") +
    (x.note ? '<div class="meta">' + esc(x.note) + "</div>" : "") +
    "</td><td>" + esc(x.cat) + '</td><td><span class="ans" hidden>' + ans +
    '</span><button type="button" class="btn plain small reveal">看谜底</button></td><td>' +
    (x.methods && x.methods.length ? tags(x.methods) : esc((x.methodNames || []).join("、"))) +
    "</td><td>" + esc(x.source) + '</td><td><span class="exp" hidden>' + esc(x.explain || "") + "</span></td></tr>";
}
var SIM_TABLE_HEAD = "<table><tr><th>谜面</th><th>谜目</th><th>谜底</th><th>方法</th><th>来源</th><th>扣合解析</th></tr>";
/* 汉字离线校验：谜目笔画核对候选字、部件重合推荐离合法、拼音谐音线索、部件候选字 */
function hanziChecks(face, cat, sims, hanzi) {
  var need = strokeNeedOf(cat);
  var f = norm(face);
  var faceParts = {}, facePinyin = {};
  var faceInfo = f.split("").map(function (ch) {
    var it = hanzi.map[ch];
    if (it) {
      decompParts(it[2]).forEach(function (c) { faceParts[c] = 1; });
      faceParts[ch] = 1;
      it[1].split("/").forEach(function (py) { if (py) facePinyin[plainPinyin(py)] = ch; });
    }
    return { ch: ch, pinyin: it ? it[1] : "", decomp: it ? it[2] : "",
             radical: it ? it[3] : "", strokes: it ? it[4] : 0, oldword: it ? it[5] : "" };
  });
  var candChars = [], seenC = {};
  sims.forEach(function (x) {
    String(x.answer || "").split("").forEach(function (ch) {
      if (hanzi.map[ch] && !seenC[ch] && candChars.length < 8) { seenC[ch] = 1; candChars.push(ch); }
    });
  });
  var rows = candChars.map(function (ch) {
    var it = hanzi.map[ch];
    var parts = decompParts(it[2]);
    var overlap = parts.filter(function (c) { return faceParts[c]; });
    var pyHit = it[1].split("/").filter(function (py) { return py && facePinyin[plainPinyin(py)]; })
      .map(function (py) { return facePinyin[plainPinyin(py)] + "（" + py + "）"; });
    return { ch: ch, pinyin: it[1], decomp: it[2], radical: it[3], strokes: it[4],
      oldword: it[5], overlap: overlap, pyHit: pyHit,
      strokeOk: need ? (it[4] === need) : null };
  });
  var compCands = [];
  if (need || /打一字/.test(cat || "")) {
    hanzi.list.forEach(function (it) {
      var ch = it[0];
      if (f.indexOf(ch) >= 0) return;
      if (need && it[4] !== need) return;
      if (!it[2]) return;
      var overlap = decompParts(it[2]).filter(function (c) { return faceParts[c]; });
      if (overlap.length >= (need ? 1 : 2))
        compCands.push({ ch: ch, strokes: it[4], decomp: it[2], overlap: overlap });
    });
    compCands.sort(function (a, b) { return b.overlap.length - a.overlap.length; });
    compCands = compCands.slice(0, 12);
  }
  return { need: need, faceInfo: faceInfo, rows: rows, compCands: compCands };
}

function riddleRow(r, why) {
return "<tr><td><b>" + esc(r.face) + "</b>" + (why && why.length?
'<div class="meta">' + esc(why.join("；")) + "</div>": "") +
"</td><td>" + esc(r.category) + '</td><td><span class="ans" hidden>' + esc(r.answer) +
'</span><button type="button" class="btn plain small reveal">看谜底</button></td><td>' +
tags(r.methods) + "</td><td>" + "★".repeat(r.difficulty) + '</td><td><span class="exp" hidden>' +
esc(r.explain) + "</span></td></tr>";
}
function bindReveal(root) {
root.querySelectorAll(".reveal").forEach(function (b) {
b.onclick = function () {
var tr = b.closest("tr");
tr.querySelectorAll(".ans,.exp").forEach(function (s) { s.hidden = false;});
b.remove();
};
});
}
var RIDDLE_TABLE_HEAD = "<table><tr><th>谜面</th><th>谜目</th><th>谜底</th><th>方法</th><th>难度</th><th>扣合解析</th></tr>";

/* 解谜入口表单：谜面一行、谜目一行，各带说明（v2.1.1） */
function solveFormHtml(faceId, catId, face, cat) {
return '<div class="solve-field"><label for="' + faceId + '">谜面</label>' +
'<p class="field-help">谜面是题目本身，就是要猜的那句话。例如：记者前去，提到约见</p>' +
'<input type="search" id="' + faceId + '" value="' + esc(face || "") +
'" placeholder="在这里输入谜面" autocomplete="off" aria-label="谜面"></div>' +
'<div class="solve-field"><label for="' + catId + '">谜目</label>' +
'<p class="field-help">谜目是答案的范围和格式，告诉你猜什么。例如：打一人物、15笔字、打一字。题目没给谜目时可以留空。</p>' +
'<input type="text" id="' + catId + '" value="' + esc(cat || "") +
'" placeholder="在这里输入谜目（可留空）" autocomplete="off" aria-label="谜目"></div>' +
'<div class="solve-submit"><button class="btn" type="submit">让 AI 回答谜底</button></div>' +
'<div class="meta">也可以把整句粘贴到谜面框（如“千里牵念情先往 15笔字”），系统会自动把谜目拆到第二行。</div>';
}
/* 谜面框粘贴整句时自动拆分谜目填入谜目框 */
function bindPasteSplit(faceId, catId) {
var faceEl = document.getElementById(faceId), catEl = document.getElementById(catId);
if (!faceEl || !catEl) return;
faceEl.addEventListener("paste", function () {
setTimeout(function () {
var p = parseQuery(faceEl.value, catEl.value);
if (p.cat && p.face!== faceEl.value.trim()) { faceEl.value = p.face; if (!catEl.value.trim()) catEl.value = p.cat;}
}, 0);
});
}

/* ================= 首页：搜索优先门面 ================= */
function viewHome() {
setTitle("首页"); navOn("");
var saved = store("dengmi_saved") || [];
app.innerHTML =
"<h1>溪寒灯谜</h1>" +
'<p class="lede">灯谜辅助答题资料站：存放全部猜谜方法（七大类 40 法 + 谜格体系）与大题库' +
"（字谜 2.7 万 + 歇后语 1.4 万 + 汉字库，分片按需加载）。把谜面粘进来，站内先用线索词、对应表与相似例谜检索“已学会的经验”，" +
"并用汉字库离线校验笔画与部件；接入你自己的大模型后，可在此基础上智能作答。</p>" +
'<form class="bigsearch" id="homeSearch">' +
'<div class="bigsearch-title">AI 解谜助手</div>' +
solveFormHtml("hface", "hcat", "", "") +
'<div class="meta">示例：<a href="#/solve?q=' + encodeURIComponent("千里牵念情先往 15笔字") + '">千里牵念情先往（15笔字）</a> · ' +
'<a href="#/solve?q=' + encodeURIComponent("航天员乘飞船，直入太空 7笔字") + '">航天员乘飞船，直入太空（7笔字）</a> · ' +
'<a href="#/solve?q=' + encodeURIComponent("千里相逢 打一字") + '">千里相逢（打一字）</a></div></form>' +
'<div class="stats">' +
'<div class="stat"><b>' + D.units.length + "</b><span>知识单元</span></div>" +
'<div class="stat"><b>40</b><span>猜制法（七大类）</span></div>' +
'<div class="stat"><b id="statRiddles">…</b><span>字谜（CC-Riddle）</span></div>' +
'<div class="stat"><b id="statXiehouyu">…</b><span>歇后语</span></div>' +
'<div class="stat"><b id="statHanzi">…</b><span>汉字库（部件/笔画）</span></div>' +
'<div class="stat"><b>' + (D.riddles.length + 29) + "</b><span>例谜（含手册29例）</span></div>" +
'<div class="stat"><b>' + D.quiz.length + "</b><span>自检题</span></div>" +
'<div class="stat"><b>' + D.sources.length + "</b><span>整合来源</span></div>" +
'<div class="stat"><b>' + saved.length + "</b><span>我的收藏作答（本机）</span></div></div>" +
'<div class="cards">' +
card("#/solve", "AI 解谜助手（主入口）", "输入谜面+谜目：检索站内经验后智能作答，谜底+方法链+别解点+扣合") +
card("#/methods", "方法库", "七大类 40 法 + 谜格体系完整存放，算子、线索词、例谜、关系跳转") +
card("#/bank", "题库", "字谜 2.7 万 / 歇后语 1.4 万 / 例谜（含手册29例）分页浏览搜索，来源 human/gen 可筛") +
card("#/ai", "AI 出谜（辅助）", "用你接入的模型按方法出谜；非核心功能") +
card("#/settings", "模型设置", "自选渠道填 API Key，只存本机浏览器") +
card("#/help", "使用说明", "怎么查、数据来源与缺口、PWA 添加到桌面、隐私说明") +
"</div>" +
"<h2>方法七大类导航</h2>" +
"<table><tr><th>大类</th><th>判定特征</th><th>法数</th><th>入口</th></tr>" +
D.classes.map(function (c) {
return "<tr><td><b>" + esc(c.name) + "</b></td><td>" + esc(c.feature) + "</td><td>" +
c.methods.length + '</td><td><a href="#/methods?class=' + c.id + '">看本类方法</a> · ' +
'<a href="#/bank?class=' + c.id + '">看本类题</a></td></tr>';
}).join("") + "</table>" +
'<p class="meta">谜格是独立的读法变换层（倒读/移字/半读/分读/减字/谐读/对偶/特殊），与方法类正交叠加，见<a href="#/methods">方法库·谜格体系</a>。</p>';
function card(href, t, p) {
return '<a class="card" href="' + href + '"><h3>' + t + "</h3><p>" + p + "</p></a>";
}
bindPasteSplit("hface", "hcat");
document.getElementById("homeSearch").onsubmit = function (e) {
e.preventDefault();
var p = parseQuery(document.getElementById("hface").value, document.getElementById("hcat").value);
location.hash = "#/solve" + (p.face? "?q=" + encodeURIComponent(p.face) +
(p.cat? "&cat=" + encodeURIComponent(p.cat): ""): "");
};
loadMeta().then(function (meta) {
var set = function (id, v) { var el = document.getElementById(id); if (el) el.textContent = v.toLocaleString("zh-CN");};
set("statRiddles", meta.counts.riddles); set("statXiehouyu", meta.counts.xiehouyu); set("statHanzi", meta.counts.hanzi);
}).catch(function () {});
}

/* ================= 智能猜谜 / 辅助答题（核心） ================= */
function savedList() { return store("dengmi_saved") || [];}
function saveAnswer(item) {
var list = savedList();
item.id = "s" + Date.now(); item.at = new Date().toISOString();
list.unshift(item); store("dengmi_saved", list.slice(0, 500));
return item;
}
function viewSolve(qs) {
setTitle("AI 解谜助手"); navOn("solve");
var parsed = parseQuery(qs.get("q") || "", qs.get("cat") || "");
var cfg = llmCfg();
app.innerHTML = crumb([["AI 解谜助手"]]) + "<h1>AI 解谜助手</h1>" +
'<p class="lede">输入谜面与谜目：站内检索线索词/迁移信号/对应表命中的候选方法、字谜+歇后语+例谜相似检索、' +
"汉字库笔画与部件离线校验（大题库分片按需加载，首次检索稍等）；" +
(cfg.key? "已接入模型，可在此基础上智能作答。":
'尚未接入模型——先看站内检索结果，去 <a href="#/settings">模型设置</a> 填自己的 Key 可解锁完整作答。') + "</p>" +
'<form class="bigsearch" id="solveForm">' +
solveFormHtml("face", "cat", parsed.face, parsed.cat) + "</form>" +
'<div id="solveOut"></div>' + savedHtml();
bindSaved(app);
var runSeq = 0;
function run() {
var p = parseQuery(document.getElementById("face").value, document.getElementById("cat").value);
document.getElementById("face").value = p.face;
document.getElementById("cat").value = p.cat;
var out = document.getElementById("solveOut");
if (!p.face) { out.innerHTML = '<div class="notice">先输入谜面。也可以去<a href="#/bank">题库</a>浏览，或在<a href="#/methods">方法库</a>查方法。</div>'; return;}
var seq = ++runSeq;
out.innerHTML = '<div class="notice">正在加载大题库分片并检索（字谜/歇后语/汉字库/对应表）…</div>';
var t0 = performance.now();
Promise.all([loadExtra(), loadKind("riddles"), loadKind("xiehouyu"), loadHanzi()])
.then(function (parts) {
if (seq!== runSeq) return;
var extra = parts[0], big = { riddles: parts[1], xiehouyu: parts[2]}, hanzi = parts[3];
var tLoad = performance.now();
var corr = corrHits(p.face, extra);
var signals = signalHits(p.face, p.cat, extra);
var recs = recommendMethods(p.face, p.cat, extra, corr, signals);
var recIds = recs.map(function (r) { return r.id;});
var sims = bigSimilar(p.face, p.cat, recIds, extra, big);
var hz = hanziChecks(p.face, p.cat, sims, hanzi);
var kwUnits = searchUnits(p.face).slice(0, 6);
var ms = Math.max(1, Math.round(performance.now() - tLoad));
var loadMs = Math.round(tLoad - t0);
var exacts = sims.filter(function (x) { return x.score >= 100;});
var html = '<p class="meta">谜面「' + esc(p.face) + "」" + (p.cat? " · 谜目「" + esc(p.cat) + "」": "") +
" · 大题库检索用时约 " + ms + " ms（分片加载 " + loadMs + " ms，缓存后近乎为零）</p>";
if (exacts.length) {
html += '<div class="notice"><b>原题命中</b>：' + exacts.map(function (x) {
return "谜底「<b>" + esc(x.answer) + "</b>」" + (x.candidate? "（待核候选，非确解）": "") +
"（来源：" + esc(x.source) + "）" + (x.note? "；" + esc(x.note): "");
}).join("<br>") + "</div>";
}
html += "<h2>① 候选方法推荐（线索词 / 迁移信号 / 对应表命中）</h2>";
if (recs.length) {
html += "<table><tr><th>方法</th><th>大类</th><th>推荐理由</th><th>操作要点</th><th></th></tr>" +
recs.map(function (r) {
var u = unitById[r.id], cls = methodClass[r.id];
return "<tr><td>" + tags([r.id]) + "</td><td>" + esc(cls? cls.name: "") + "</td><td>" +
esc(r.reasons.join("；")) + "</td><td>" + esc(u.io? u.io.operation: u.summary) +
'</td><td><a href="#/bank?tab=example&m=' + r.id + '">本法题</a></td></tr>';
}).join("") + "</table>";
} else {
html += '<div class="notice">线索词未直接命中：多半是会意/借代类（无标记词，靠别解）。建议先顿读找别解，再看下方相似例谜与相关单元。</div>';
}
html += "<h2>② 相似检索（字谜 2.7 万 + 歇后语 1.4 万 + 例谜）</h2>";
html += sims.length? SIM_TABLE_HEAD + sims.map(simRow).join("") + "</table>"
: '<div class="notice">大题库暂无足够相似的条目。方法推荐与 AI 作答仍可参考。</div>';
html += "<h2>③ 汉字离线校验（笔画 / 部件 / 谐音）</h2>";
html += '<p class="meta">谜面逐字：' + hz.faceInfo.map(function (x) {
return x.ch + (x.strokes? "（" + x.strokes + "画" + (x.decomp? " " + x.decomp: "") +
(x.pinyin? " " + x.pinyin: "") + "）": "（汉字库未收）");
}).join(" ") + (hz.need? " · 谜目要求 <b>" + hz.need + " 笔</b>": "") + "</p>";
if (hz.rows.length) {
html += "<table><tr><th>候选字</th><th>笔画校验</th><th>部件（IDS）</th><th>与谜面部件重合</th><th>拼音 / 谐音线索</th></tr>" +
hz.rows.map(function (r) {
return "<tr><td><b>" + esc(r.ch) + "</b>" + (r.oldword? '<div class="meta">繁体 ' + esc(r.oldword) + "</div>": "") +
"</td><td>" + (r.strokeOk === null? r.strokes + " 画（谜目未限定笔画）":
(r.strokeOk? "✓ " + r.strokes + " 画，符合谜目": "✗ " + r.strokes + " 画，不符谜目 " + hz.need + " 笔")) +
"</td><td>" + esc(r.decomp || "—") + (r.radical? '<div class="meta">部首 ' + esc(r.radical) + "</div>": "") +
"</td><td>" + (r.overlap.length? esc(r.overlap.join("、")) + "（离合法线索）": "无") +
"</td><td>" + esc(r.pinyin || "—") + (r.pyHit.length? '<div class="meta">与谜面字谐音：' + esc(r.pyHit.join("、")) + "</div>": "") +
"</td></tr>";
}).join("") + "</table>";
}
if (hz.compCands.length) {
html += '<p class="meta">部件候选字（' + (hz.need? hz.need + " 画且": "") +
"与谜面字部件重合，仅作离合线索、非谜底断言）：" +
hz.compCands.map(function (c) {
return '<span class="tag hot">' + esc(c.ch) + " " + c.strokes + "画 " + esc(c.decomp) +
"（重合 " + esc(c.overlap.join("")) + "）</span>";
}).join("") + "</p>";
}
html += "<h2>④ 对应表与迁移信号</h2>";
if (corr.length || signals.length) {
html += "<table><tr><th>命中词</th><th>类别</th><th>对应关系 / 操作</th><th>推荐方法</th></tr>" +
signals.map(function (sh) {
return "<tr><td><b>" + esc(sh.words.join("/")) + "</b></td><td>迁移信号（手册01）</td><td>" +
esc(sh.sig.op) + "</td><td>" + tags(sh.sig.methods) + "</td></tr>";
}).join("") +
corr.map(function (e) {
return "<tr><td><b>" + esc(e.w) + "</b></td><td>" + esc(e.k) + "</td><td>" +
esc(e.r) + "</td><td>" + tags(e.m) + "</td></tr>";
}).join("") + "</table>" +
'<p class="meta">单字对应（如地支/简称单字）只作线索，须结合谜目与扣合复核，勿倒吊、勿重门。</p>';
} else {
html += '<div class="notice">谜面未命中对应表（地支生肖/天干五行/地名简称/年龄别称/借代集）与迁移信号词。</div>';
}
if (kwUnits.length) {
html += "<h2>⑤ 相关知识单元</h2><table><tr><th>编号</th><th>标题</th><th>摘要</th></tr>" +
kwUnits.map(function (u) {
return "<tr><td>" + u.id + '</td><td><a href="#/unit/' + u.id + '"><b>' + esc(u.title) +
"</b></a></td><td>" + esc(u.summary) + "</td></tr>";}).join("") + "</table>";
}
html += "<h2>⑥ 智能作答（检索增强）</h2><div id=\"aiSolve\">";
if (cfg.key) {
html += '<p class="meta">将以《中文灯谜解题手册·01》提示词为基底，把上方方法算子、相似条目、对应表、汉字校验组装成提示词，' +
"发给你的模型（" + esc(cfg.model) + "）作答；结果经面底不犯/字数/笔画自动校验，不合格标存疑，推断与疑点须注明。</p>" +
'<div class="btnrow"><button class="btn" id="aiSolveBtn">让 AI 依据站内经验作答</button></div><div id="aiSolveOut"></div>';
} else {
html += '<div class="notice">未接入大模型：以上站内检索即离线辅助。去 <a href="#/settings">模型设置</a> ' +
"选渠道填自己的 Key（只存本机），即可解锁检索增强作答（谜底+方法链+别解点+扣合说明+疑点）。</div>";
}
html += "</div>";
out.innerHTML = html;
bindReveal(out);
var btn = document.getElementById("aiSolveBtn");
if (btn) btn.onclick = function () {
aiSolve(p, { recs: recs, sims: sims, corr: corr, signals: signals, hz: hz, extra: extra}, btn);
};
}).catch(function (err) {
if (seq!== runSeq) return;
out.innerHTML = '<div class="notice">大题库加载失败：' + esc(err.message) +
"。请检查网络后重试；方法库与站内例谜仍可查阅。</div>";
});
}
bindPasteSplit("face", "cat");
document.getElementById("solveForm").onsubmit = function (e) { e.preventDefault(); run();};
if (parsed.face) run();
}
function aiSolve(p, ctx, btn) {
var cfg = llmCfg(), out = document.getElementById("aiSolveOut");
btn.disabled = true;
out.innerHTML = '<div class="notice">正在调用你的模型（' + esc(cfg.model) +
"），流式输出边生成边显示；推理型模型思考阶段可能较久。</div>" +
'<pre class="streambox" id="aiStream" hidden></pre>';
var methodCtx = ctx.recs.slice(0, 3).map(function (r) {
var u = unitById[r.id];
return "- " + u.title + "（" + r.reasons.slice(0, 2).join("；") + "）" +
(u.io? " 操作:" + u.io.operation + " 校验:" + u.io.validation: " " + u.summary);
}).join("\n");
var simCtx = ctx.sims.slice(0, 3).map(function (x) {
return "- 谜面「" + x.face + "」谜目「" + x.cat + "」谜底「" + x.answer + "」" +
(x.candidate? "（待核候选，非确解）": "") + " 来源:" + x.source +
(x.methods && x.methods.length? " 方法:" + x.methods.map(methodName).join("、"): "") +
(x.methodNames && x.methodNames.length? " 方法:" + x.methodNames.join("、"): "") +
(x.explain? " 扣合:" + String(x.explain).slice(0, 80): "") + (x.note? " 注:" + String(x.note).slice(0, 40): "");
}).join("\n");
var corrCtx = ctx.signals.map(function (sh) {
return "- 迁移信号「" + sh.words.join("/") + "」→" + sh.sig.op;
}).concat(ctx.corr.slice(0, 4).map(function (e) {
return "- 对应表「" + e.w + "」（" + e.k + "）：" + e.r;
})).join("\n");
var hz = ctx.hz;
var hzCtx = (hz.need? "谜目要求 " + hz.need + " 笔，候选字笔画须逐一核对。\n": "") +
hz.rows.slice(0, 5).map(function (r) {
return "- 候选字「" + r.ch + "」" + r.strokes + "画 部件" + (r.decomp || "未知") +
(r.overlap.length? " 与谜面部件重合:" + r.overlap.join("、"): "") +
(r.pyHit.length? " 谐音线索:" + r.pyHit.join("、"): "");
}).join("\n") +
(hz.compCands.length? "\n部件候选字（仅离合线索）：" +
hz.compCands.slice(0, 8).map(function (c) { return c.ch + "(" + c.strokes + "画 " + c.decomp + ")";}).join(" "): "");
var tpl = ctx.extra.template || {};
var sys = ctx.extra.prompt + "\n" + (ctx.extra.discipline || "") + "\n" +
"解析按标准模板（标杆例：记者前去，提到约见→纪昀）：流程 " +
(tpl.workflow || []).map(function (w) { return String(w).split("：")[0]; }).join("→") +
"。反模式（禁止）：" + (tpl.antiPatterns || []).slice(0, 5).map(function (a) {
return String(a).split("（")[0]; }).join("；") + "\n" +
"硬规则：面底不犯（谜底不得含谜面中任何字，含通假）；谜目字数/类别/笔画须匹配并核对；" +
"别解成立、扣合唯一、无抛荒踏空；待核候选与错题复盘中的错误猜测不得当作确解引用。" +
"推不通就标存疑与置信，不硬编解析。输出要求：禁止输出思考过程，禁止解释文字，禁止markdown代码块，只输出一个JSON对象本身。";
var user = "" + p.face + "\n" + (p.cat || "未给出") + "\n" +
"\n\n站内候选方法：\n" + (methodCtx || "无直接命中，考虑会意/借代类别解") +
"\n\n站内相似条目（字谜/歇后语/例谜检索）：\n" + (simCtx || "无") +
"\n\n对应表与迁移信号：\n" + (corrCtx || "无命中") +
"\n\n汉字库离线校验：\n" + (hzCtx || "无") +
'\n\n输出 JSON：{"answer":"谜底或暂猜","riddleType":"谜类","grid":null,' +
'"methods":["主法","辅法"],"steps":[{"segment":"分段","operation":"操作","detail":"原文片段→操作→部件","result":"中间结果"}],' +
'"reassembly":"拼回谜底","validation":{"面底不犯":true,"双向覆盖":true,"唯一性":true,"别解支点":"…"},' +
'"confidence":"高|中|中低|低|存疑","notes":"疑点（无则空）"}';
callLLMJSON(cfg, [{ role: "system", content: sys}, { role: "user", content: user}], 2000, streamRender("aiStream"))
.then(function (r) {
var errs = validateRiddle({ face: p.face, answer: r.answer, category: p.cat})
  .concat(validateAnalysis(p.face, p.cat, r));
var conf = r.confidence == null ? "未给出" :
  (typeof r.confidence === "number" ? Math.round(r.confidence * 100) + "%" : String(r.confidence));
var methods = r.methods || r.methodChain || [];
var steps = Array.isArray(r.steps) ? r.steps : [];
var val = r.validation || {};
out.innerHTML =
'<div class="riddlebox"><div class="cat">AI 作答 · 置信度 ' + esc(conf) +
(errs.length? ' · <span style="color:var(--bad)">自动校验存疑：' + esc(errs.join("；")) + "</span>": " · 自动校验通过") +
'</div><div class="face">谜底：' + esc(r.answer || "（空）") + "</div>" +
"<p><b>谜类：</b>" + esc(r.riddleType || "未给出") + "　<b>谜格：</b>" + esc(r.grid || "无格") +
"　<b>方法（主+辅）：</b>" + esc(methods.join(" + ") || "未给出") + "</p>" +
(steps.length ? "<table><tr><th>谜面分段</th><th>操作</th><th>部件/笔画级说明</th><th>中间结果</th></tr>" +
  steps.map(function (st) {
    return "<tr><td>" + esc(st.segment || "") + "</td><td>" + esc(st.operation || "") +
      "</td><td>" + esc(st.detail || "") + "</td><td>" + esc(st.result || "") + "</td></tr>";
  }).join("") + "</table>" : "<p><b>逐段扣合：</b>" + esc(r.explain || "未给出") + "</p>") +
"<p><b>重组验证：</b>" + esc(r.reassembly || "未给出") + "</p>" +
"<p><b>校验：</b>面底不犯 " + (val["面底不犯"] ? "✓" : "✗/未报") +
" · 双向覆盖 " + (val["双向覆盖"] ? "✓" : "✗/未报") +
" · 唯一性 " + (val["唯一性"] ? "✓" : "✗/未报") +
" · 别解支点：" + esc(val["别解支点"] || r.alternativeReading || "未给出") + "</p>" +
((r.notes || r.doubt) ? "<p><b>存疑/备注：</b>" + esc(r.notes || r.doubt) + "</p>" : "") +
'<div class="btnrow"><button class="btn" id="saveAi">收藏本次作答</button>' +
'<button class="btn plain" id="markWrong">不对，我来纠错</button></div>' +
'<div id="correctBox"></div><div class="feedback" id="saveFb"></div></div>';
document.getElementById("saveAi").onclick = function () {
saveAnswer({ face: p.face, cat: p.cat, answer: r.answer,
explain: (r.steps || []).map(function (st) { return st.segment + "→" + st.operation + "→" + st.result; }).join("；") || r.explain || "",
methodChain: methods, alternativeReading: (r.validation || {})["别解支点"] || "",
source: "ai", correct: null, note: errs.length? "校验存疑：" + errs.join("；"): ""});
var fb = document.getElementById("saveFb");
fb.className = "feedback show ok"; fb.textContent = "已收藏到本机（下方收藏列表可导出 JSON）。";
refreshSaved();
};
document.getElementById("markWrong").onclick = function () {
document.getElementById("correctBox").innerHTML =
'<div class="answerline"><input type="text" id="correctAns" placeholder="正确谜底" aria-label="正确谜底">' +
'<input type="text" id="correctNote" placeholder="纠错备注（扣合/方法）" aria-label="纠错备注">' +
'<button class="btn" id="saveCorrect">保存纠错</button></div>';
document.getElementById("saveCorrect").onclick = function () {
saveAnswer({ face: p.face, cat: p.cat, answer: document.getElementById("correctAns").value.trim(),
explain: document.getElementById("correctNote").value.trim(), methodChain: methods,
alternativeReading: "", source: "manual-correction", correct: true,
note: "纠正 AI 作答「" + (r.answer || "") + "」（旧候选保留）"});
var fb = document.getElementById("saveFb");
fb.className = "feedback show ok"; fb.textContent = "纠错已存本机，可导出 JSON 供扩充题库。";
refreshSaved();
};
};
})
.catch(function (err) {
out.innerHTML = '<div class="notice">作答失败：' + esc(err.message) + "。" + esc(llmErrHint(err, cfg)) +
' 站内检索结果仍可参考；可检查 <a href="#/settings">模型设置</a> 后重试。</div>';
})
.then(function () { btn.disabled = false;});
}
function savedHtml() {
var list = savedList();
return '<div id="savedBox"><h2>我的收藏 / 纠错（只存本机）</h2>' +
(list.length?
"<table><tr><th>谜面</th><th>谜目</th><th>谜底</th><th>来源</th><th>备注</th><th></th></tr>" +
list.map(function (x, i) {
return "<tr><td><b>" + esc(x.face) + "</b></td><td>" + esc(x.cat || "") + "</td><td>" + esc(x.answer) +
"</td><td>" + esc(x.source === "ai"? "AI作答": "人工纠错") + "</td><td>" + esc(x.note || x.explain || "") +
'</td><td><button type="button" class="btn plain small delSaved" data-i="' + i + '">删除</button></td></tr>';
}).join("") + "</table>" +
'<div class="btnrow"><button class="btn ghost" id="exportSaved">导出 JSON（扩充题库用）</button>' +
'<button class="btn plain" id="clearSaved">清空收藏</button></div>'
: '<p class="meta">暂无收藏。AI 作答后可收藏/纠错，存本机并可导出 JSON，为以后扩充题库留数据出口。</p>') +
"</div>";
}
function refreshSaved() {
var box = document.getElementById("savedBox");
if (box) { box.outerHTML = savedHtml(); bindSaved(app);}
}
function bindSaved(root) {
var exp = root.querySelector("#exportSaved"), clr = root.querySelector("#clearSaved");
if (exp) exp.onclick = function () {
var blob = new Blob([JSON.stringify(savedList(), null, 2)], { type: "application/json"});
var a = document.createElement("a");
a.href = URL.createObjectURL(blob); a.download = "dengmi-saved.json"; a.click();
setTimeout(function () { URL.revokeObjectURL(a.href);}, 2000);
};
if (clr) clr.onclick = function () { store("dengmi_saved", []); refreshSaved();};
root.querySelectorAll(".delSaved").forEach(function (b) {
b.onclick = function () {
var list = savedList(); list.splice(+b.getAttribute("data-i"), 1);
store("dengmi_saved", list); refreshSaved();
};
});
}

/* ================= 方法库 ================= */
function viewMethods(qs) {
  setTitle("方法库"); navOn("methods");
  var cls = qs.get("class") || "";
  var theory = D.units.filter(function (u) { return u.id.charAt(0) === "u"; });
  var sections = {};
  theory.forEach(function (u) { (sections[u.section] = sections[u.section] || []).push(u); });
  app.innerHTML = crumb([["方法库"]]) + "<h1>方法库</h1>" +
    '<p class="lede">全部猜谜方法存放处：七大类 40 法（每法含算子、线索词、校验、例谜）+ 谜格变换层 + 理论单元。' +
    "查到方法后，可跳到题库看本法题，或回 AI 解谜助手用线索词检索。</p>" +
    D.classes.filter(function (c) { return !cls || c.id === cls; }).map(function (c) {
      return "<h2>" + esc(c.name) + "</h2><p class=\"meta\">判定特征：" + esc(c.feature) +
        "<br>常用操作：" + esc(c.ops || "") + "</p>" +
        "<table><tr><th>方法</th><th>摘要</th><th>线索词</th><th>例谜</th><th>入口</th></tr>" +
        c.methods.map(function (m) {
          var u = unitById[m];
          var n = D.riddles.filter(function (r) { return r.methods.indexOf(m) >= 0; }).length;
          return '<tr><td><a href="#/unit/' + m + '"><b>' + esc(u.title) + "</b></a></td><td>" + esc(u.summary) +
            "</td><td>" + (u.io ? u.io.cueWords.map(function (w) {
              return '<span class="tag hot">' + esc(w) + "</span>"; }).join("") : "") +
            "</td><td>" + n + ' 条</td><td><a href="#/bank?m=' + m + '">本法题</a></td></tr>';
        }).join("") + "</table>";
    }).join("") +
    (cls ? '<p><a href="#/methods">← 查看全部大类</a></p>' : "") +
    "<h2>谜格体系（读法变换层）</h2>" +
    '<p class="meta">' + esc(D.gridLayer.name) + "。谜格标在谜目处，先定读法变换，再用方法扣合；一谜至多一格。</p>" +
    "<table><tr><th>格类</th><th>格名（规则）</th><th>关联方法</th><th>规格单元</th></tr>" +
    D.gridLayer.classes.map(function (g) {
      return "<tr><td><b>" + esc(g.name) + "</b></td><td>" + g.grids.map(esc).join("；") + "</td><td>" +
        esc((g.relatedMethods || []).join("、")) + '</td><td><a href="#/unit/' + g.specUnit + '">' + g.specUnit + "</a></td></tr>";
    }).join("") + "</table>" +
    "<h2>理论与规则单元</h2>" +
    Object.keys(sections).map(function (sec) {
      return "<h3>" + esc(sec) + "</h3><table><tr><th>编号</th><th>标题</th><th>摘要</th><th>来源</th></tr>" +
        sections[sec].map(function (u) {
          return "<tr><td>" + u.id + '</td><td><a href="#/unit/' + u.id + '"><b>' + esc(u.title) +
            "</b></a></td><td>" + esc(u.summary) + "</td><td>" + esc(u.source) + "</td></tr>";
        }).join("") + "</table>";
    }).join("");
}

/* ---------- 单元详情 ---------- */
function viewUnit(id) {
  var u = unitById[id];
  if (!u) { app.innerHTML = crumb([["方法库", "#/methods"]]) + "<h1>未找到该单元</h1>"; return; }
  setTitle(u.title); navOn("methods");
  var rels = D.relations.filter(function (r) { return r.from === id || r.to === id; });
  var riddles = D.riddles.filter(function (r) { return r.methods.indexOf(id) >= 0; });
  var quiz = D.quiz.filter(function (q) { return q.unit === id; });
  var cls = methodClass[id];
  var html = crumb([["方法库", "#/methods"], [u.section], [u.title]]) +
    "<h1>" + esc(u.title) + '</h1><p class="meta">编号 ' + u.id + " · " + esc(u.section) +
    (cls ? " · " + esc(cls.name) : "") + " · 来源：" + esc(u.source) + "（" + esc(u.locator) + "）</p>" +
    "<p>" + esc(u.summary) + "</p><h2>要点</h2><ul class=\"points\">" +
    u.points.map(function (p) { return "<li>" + esc(p) + "</li>"; }).join("") + "</ul>";
  if (u.io) {
    html += "<h2>方法算子（io）</h2><table class=\"kv\">" +
      "<tr><th>输入</th><td>" + esc(u.io.input) + "</td></tr>" +
      "<tr><th>操作</th><td>" + esc(u.io.operation) + "</td></tr>" +
      "<tr><th>输出</th><td>" + esc(u.io.output) + "</td></tr>" +
      "<tr><th>线索词</th><td>" + u.io.cueWords.map(function (w) { return '<span class="tag hot">' + esc(w) + "</span>"; }).join("") + "</td></tr>" +
      "<tr><th>校验</th><td>" + esc(u.io.validation) + "</td></tr></table>" +
      '<div class="btnrow"><a class="btn" href="#/bank?m=' + id + '">查本法题库</a>' +
      '<a class="btn ghost" href="#/solve">去 AI 解谜助手</a>' +
      '<a class="btn plain" href="#/ai?m=' + id + '">AI 按此法出谜（辅助）</a></div>';
  }
  if (riddles.length) {
    html += "<h2>本法例谜</h2>" + RIDDLE_TABLE_HEAD +
      riddles.map(function (r) { return riddleRow(r); }).join("") + "</table>";
  }
  if (quiz.length) {
    html += "<h2>关联自检题</h2><ul>" + quiz.map(function (q) {
      return "<li>" + esc(q.question) + ' <span class="meta">（答案：' + esc(q.options[q.answer]) + "）</span></li>"; }).join("") + "</ul>";
  }
  if (rels.length) {
    html += "<h2>关系跳转</h2><ul class=\"rel-list\">" + rels.map(function (r) {
      var other = r.from === id ? r.to : r.from, dir = r.from === id ? "→" : "←";
      var ou = unitById[other];
      return "<li>" + dir + ' <a href="#/unit/' + other + '">' + esc(ou ? ou.title : other) +
        '</a> <span class="tag">' + esc(r.type) + "</span></li>"; }).join("") + "</ul>";
  }
  app.innerHTML = html;
  bindReveal(app);
}

/* ================= 题库（存放与查阅） ================= */
function viewBank(qs) {
  setTitle("题库"); navOn("bank");
  var tab = qs.get("tab") || ((qs.get("m") || qs.get("class")) ? "example" : "riddles");
  var state = { tab: tab, q: qs.get("q") || "", src: qs.get("src") || "",
    m: qs.get("m") || "", cls: qs.get("class") || "", diff: qs.get("diff") || "",
    cat: qs.get("cat") || "", status: qs.get("status") || "",
    page: Math.max(1, +(qs.get("page") || 1)) };
  var PAGE = 50;
  app.innerHTML = crumb([["题库"]]) + "<h1>题库</h1>" +
    '<p class="lede">全量浏览与搜索：字谜（CC-Riddle，human 人工 / gen 生成可筛）、歇后语、' +
    "例谜（站内例谜 + 手册01 的 29 例，状态如实标注）。分片按需加载：浏览只取当前页所在分片，搜索才取全部分片。" +
    "谜底默认隐藏，点开核对。</p>" +
    '<div class="tabs" role="tablist">' +
    [["riddles", "字谜"], ["xiehouyu", "歇后语"], ["example", "例谜（含手册29例）"]].map(function (t) {
      return '<button type="button" class="tab' + (state.tab === t[0] ? " on" : "") +
        '" data-tab="' + t[0] + '">' + t[1] + "</button>";
    }).join("") + "</div>" +
    '<form class="toolbar" id="bf">' +
    '<div class="field grow"><label for="bq">关键词（谜面/谜底）</label>' +
    '<input type="search" id="bq" value="' + esc(state.q) + '" placeholder="如：千里、航天员、框框…"></div>' +
    '<div class="field" id="srcField"><label for="bsrc">来源</label><select id="bsrc">' +
    '<option value="">全部（human+gen）</option>' +
    '<option value="h"' + (state.src === "h" ? " selected" : "") + ">human 人工</option>" +
    '<option value="g"' + (state.src === "g" ? " selected" : "") + ">gen 生成</option></select></div>" +
    '<div class="field" id="statusField"><label for="bstatus">例谜状态</label><select id="bstatus">' +
    '<option value="">全部</option><option value="site">站内例谜</option>' +
    '<option value="user_key">手册·用户给定</option><option value="inferred">手册·推断</option>' +
    '<option value="review">手册·待核候选</option></select></div>' +
    '<div class="field" id="mField"><label for="bm">具体方法（40法）</label><select id="bm">' +
    '<option value="">全部方法</option>' +
    D.classes.map(function (c) { return '<optgroup label="' + esc(c.name) + '">' + c.methods.map(function (m) {
      return '<option value="' + m + '"' + (state.m === m ? " selected" : "") + ">" +
        esc(unitById[m].title) + "</option>"; }).join("") + "</optgroup>"; }).join("") +
    "</select></div>" +
    '<button class="btn" type="submit">搜索</button>' +
    '<button class="btn ghost" type="button" id="bclear">清空</button>' +
    '<button class="btn plain" type="button" id="showAll">显示本页谜底</button></form>' +
    '<div id="bankOut"><div class="notice">加载中…</div></div>' +
    '<div id="quizBox"></div>';
  document.getElementById("bstatus").value = state.status;
  function syncFields() {
    document.getElementById("srcField").style.display = state.tab === "riddles" ? "" : "none";
    document.getElementById("statusField").style.display = state.tab === "example" ? "" : "none";
    document.getElementById("mField").style.display = state.tab === "example" ? "" : "none";
    app.querySelectorAll(".tab").forEach(function (b) {
      b.classList.toggle("on", b.getAttribute("data-tab") === state.tab);
    });
  }
  function pager(total) {
    var pages = Math.max(1, Math.ceil(total / PAGE));
    if (state.page > pages) state.page = pages;
    return '<div class="pager"><button type="button" class="btn plain small" id="pgPrev"' +
      (state.page <= 1 ? " disabled" : "") + ">上一页</button>" +
      "<span>第 " + state.page + " / " + pages + " 页 · 共 " + total.toLocaleString("zh-CN") + " 条</span>" +
      '<button type="button" class="btn plain small" id="pgNext"' +
      (state.page >= pages ? " disabled" : "") + ">下一页</button></div>";
  }
  function bindPager(total) {
    var prev = document.getElementById("pgPrev"), next = document.getElementById("pgNext");
    if (prev) prev.onclick = function () { state.page--; render(); };
    if (next) next.onclick = function () { state.page++; render(); };
  }
  var seq = 0;
  function render() {
    syncFields();
    var my = ++seq;
    var out = document.getElementById("bankOut");
    out.innerHTML = '<div class="notice">加载中…</div>';
    document.getElementById("quizBox").innerHTML = "";
    var t0 = performance.now();
    function done(html, total) {
      if (my !== seq) return;
      var ms = Math.max(1, Math.round(performance.now() - t0));
      out.innerHTML = '<p class="meta">共 ' + total.toLocaleString("zh-CN") +
        " 条（用时约 " + ms + " ms）</p>" + pager(total) + html + pager(total);
      bindReveal(out); bindPager(total);
    }
    function fail(err) {
      if (my !== seq) return;
      out.innerHTML = '<div class="notice">题库加载失败：' + esc(err.message) + "。请检查网络后重试。</div>";
    }
    if (state.tab === "example") { renderExample(done, fail); return; }
    var kind = state.tab;
    var searching = !!(state.q || (kind === "riddles" && state.src));
    if (!searching) {
      /* 浏览：只取当前页所在分片 */
      loadMeta().then(function (meta) {
        var total = meta.counts[kind];
        var start = (state.page - 1) * PAGE;
        if (start >= total) { state.page = Math.max(1, Math.ceil(total / PAGE)); start = (state.page - 1) * PAGE; }
        var shardIdx = Math.floor(start / meta.chunk);
        return fetchJSON("data/" + meta.shards[kind][shardIdx]).then(function (part) {
          var offset = start - shardIdx * meta.chunk;
          var items = part.items.slice(offset, offset + PAGE);
          if (items.length < PAGE && meta.shards[kind][shardIdx + 1]) {
            return fetchJSON("data/" + meta.shards[kind][shardIdx + 1]).then(function (next) {
              items = items.concat(next.items.slice(0, PAGE - items.length));
              done(bigTable(kind, items), total);
            });
          }
          done(bigTable(kind, items), total);
        });
      }).catch(fail);
    } else {
      loadKind(kind).then(function (items) {
        var kw = state.q;
        var filtered = items.filter(function (it) {
          if (kind === "riddles" && state.src && it[2] !== state.src) return false;
          if (kw && it[0].indexOf(kw) < 0 && it[1].indexOf(kw) < 0) return false;
          return true;
        });
        var total = filtered.length;
        var pages = Math.max(1, Math.ceil(total / PAGE));
        if (state.page > pages) state.page = pages;
        done(bigTable(kind, filtered.slice((state.page - 1) * PAGE, state.page * PAGE)), total);
      }).catch(fail);
    }
  }
  function bigTable(kind, items) {
    if (!items.length) return '<div class="notice">没有匹配条目，放宽关键词或清空筛选。</div>';
    if (kind === "riddles") {
      return "<table><tr><th>谜面</th><th>谜目</th><th>谜底</th><th>来源</th></tr>" +
        items.map(function (it) {
          return "<tr><td><b>" + esc(it[0]) + "</b></td><td>打一字</td>" +
            '<td><span class="ans" hidden>' + esc(it[1]) + '</span>' +
            '<button type="button" class="btn plain small reveal">看谜底</button></td><td>' +
            (it[2] === "h" ? '<span class="tag hot">human 人工</span>' : '<span class="tag">gen 生成</span>') +
            "</td></tr>";
        }).join("") + "</table>";
    }
    return "<table><tr><th>歇后语（前半）</th><th>谜底（后半）</th><th>来源</th></tr>" +
      items.map(function (it) {
        return "<tr><td><b>" + esc(it[0]) + "</b></td>" +
          '<td><span class="ans" hidden>' + esc(it[1]) + '</span>' +
          '<button type="button" class="btn plain small reveal">看谜底</button></td>' +
          "<td>chinese-xinhua</td></tr>";
      }).join("") + "</table>";
  }
  function renderExample(done, fail) {
    loadExtra().then(function (extra) {
      var rows = D.riddles.map(function (r) { return { kind: "site", r: r }; })
        .concat(extra.cases.map(function (c) { return { kind: "case", c: c }; }));
      var classMethods = null;
      if (state.cls) D.classes.forEach(function (c) { if (c.id === state.cls) classMethods = c.methods; });
      rows = rows.filter(function (row) {
        if (state.status) {
          if (state.status === "site" && row.kind !== "site") return false;
          if (state.status !== "site" && !(row.kind === "case" && row.c.status === state.status)) return false;
        }
        if (row.kind === "site") {
          var r = row.r;
          if (state.m && r.methods.indexOf(state.m) < 0) return false;
          if (classMethods && !r.methods.some(function (m) { return classMethods.indexOf(m) >= 0; })) return false;
          if (state.diff && r.difficulty != state.diff) return false;
          if (state.cat && r.category !== state.cat) return false;
          if (state.q && (r.face + r.answer + r.explain).indexOf(state.q) < 0) return false;
        } else {
          var c = row.c;
          if (state.m || classMethods || state.diff) return false;
          if (state.cat && c.target !== state.cat) return false;
          if (state.q && (c.clue + (c.answer || "") + (c.candidate || "") + c.explanation).indexOf(state.q) < 0) return false;
        }
        return true;
      });
      var total = rows.length;
      var pages = Math.max(1, Math.ceil(total / PAGE));
      if (state.page > pages) state.page = pages;
      var pageRows = rows.slice((state.page - 1) * PAGE, state.page * PAGE);
      var html = pageRows.length ?
        "<table><tr><th>谜面</th><th>谜目</th><th>谜底</th><th>方法/状态</th><th>解析/备注</th></tr>" +
        pageRows.map(function (row) {
          if (row.kind === "site") {
            var r = row.r;
            return "<tr><td><b>" + esc(r.face) + '</b><div class="meta">站内例谜 · ' + esc(r.source) +
              "</div></td><td>" + esc(r.category) + '</td><td><span class="ans" hidden>' + esc(r.answer) +
              '</span><button type="button" class="btn plain small reveal">看谜底</button></td><td>' +
              tags(r.methods) + " " + "★".repeat(r.difficulty) +
              '</td><td><span class="exp" hidden>' + esc(r.explain) + "</span></td></tr>";
          }
          var c = row.c;
          var ans = c.answer || ((c.candidate || "") + "（待核候选，非确解）");
          return "<tr><td><b>" + esc(c.clue) + '</b><div class="meta">手册01 第' + c.id + "例" +
            (c.note ? "；" + esc(c.note) : "") + "</div></td><td>" + esc(c.target) +
            '</td><td><span class="ans" hidden>' + esc(ans) +
            '</span><button type="button" class="btn plain small reveal">看谜底</button></td><td>' +
            '<span class="tag' + (c.status === "review" ? " hot" : "") + '">' + STATUS_LABEL[c.status] + "</span>" +
            esc(c.methods.join("、")) +
            '</td><td><span class="exp" hidden>' + esc(c.explanation) + "</span></td></tr>";
        }).join("") + "</table>"
        : '<div class="notice">没有匹配的例谜，放宽筛选或换关键词。</div>';
      done(html, total);
      renderQuiz();
    }).catch(fail);
  }
  function renderQuiz() {
    var quiz = D.quiz.filter(function (x) {
      if (state.m && x.unit !== state.m) return false;
      if (state.q && x.question.indexOf(state.q) < 0) return false;
      return true;
    });
    var box = document.getElementById("quizBox");
    box.innerHTML = "<h2>自检题（" + quiz.length + " 道）</h2>" +
      '<p class="meta">检验方法与规则掌握程度；答案默认隐藏。</p>' +
      (quiz.length ? "<table><tr><th>题目</th><th>选项</th><th>答案</th><th>关联单元</th></tr>" +
        quiz.map(function (x) {
          return "<tr><td><b>" + esc(x.question) + "</b></td><td>" +
            x.options.map(function (o, i) { return "ABCD"[i] + ". " + esc(o); }).join("<br>") +
            '</td><td><span class="ans" hidden>' + esc(x.options[x.answer]) +
            '</span><button type="button" class="btn plain small reveal">看答案</button></td>' +
            '<td><a href="#/unit/' + x.unit + '">' + x.unit + "</a></td></tr>";
        }).join("") + "</table>" : '<div class="notice">当前筛选下无自检题。</div>');
    bindReveal(box);
  }
  app.querySelectorAll(".tab").forEach(function (b) {
    b.onclick = function () {
      state.tab = b.getAttribute("data-tab"); state.page = 1;
      state.q = ""; state.src = ""; state.status = ""; state.m = "";
      document.getElementById("bq").value = "";
      document.getElementById("bsrc").value = "";
      document.getElementById("bstatus").value = "";
      document.getElementById("bm").value = "";
      render();
    };
  });
  document.getElementById("bf").onsubmit = function (e) {
    e.preventDefault();
    state.q = document.getElementById("bq").value.trim();
    state.src = document.getElementById("bsrc").value;
    state.status = document.getElementById("bstatus").value;
    state.m = document.getElementById("bm").value;
    state.page = 1; render();
  };
  document.getElementById("bclear").onclick = function () {
    state.q = ""; state.src = ""; state.status = ""; state.m = "";
    state.cls = ""; state.diff = ""; state.cat = ""; state.page = 1;
    document.getElementById("bq").value = "";
    document.getElementById("bsrc").value = "";
    document.getElementById("bstatus").value = "";
    document.getElementById("bm").value = "";
    render();
  };
  document.getElementById("showAll").onclick = function () {
    app.querySelectorAll(".ans,.exp").forEach(function (el) { el.hidden = false; });
    app.querySelectorAll(".reveal").forEach(function (b) { b.remove(); });
  };
  render();
}
/* ================= 大模型设置（BYOK，辅助功能） ================= */
var PROVIDERS = [
  { id: "deepseek", name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat", cors: true, note: "支持浏览器直连" },
  { id: "qwen", name: "通义千问（阿里云百炼）", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen-plus", cors: false, note: "建议走代理模式" },
  { id: "glm", name: "智谱 GLM（国内 BigModel）", baseUrl: "https://open.bigmodel.cn/api/paas/v4", model: "glm-4.7-flash", cors: true, note: "免费：GLM-4.7-Flash 等 Flash 模型免费（低并发），手机号注册、不绑卡；与下方 Z.AI 国际站是两个平台、Key 不通用" },
  { id: "zai", name: "智谱 Z.AI（国际站·免费）", baseUrl: "https://api.z.ai/api/paas/v4", model: "glm-4.7-flash", cors: false, note: "免费：glm-4.7-flash/4.5-flash 免费，约 1000 次/天；邮箱注册、不绑卡；默认代理模式" },
  { id: "groq", name: "Groq（免费·快）", baseUrl: "https://api.groq.com/openai/v1", model: "qwen/qwen3.8-27b", cors: false, note: "免费：约 30 次/分、1000 次/天（以控制台为准），速度极快；邮箱注册、不绑卡；默认代理模式；也可改 openai/gpt-oss-120b" },
  { id: "openrouter", name: "OpenRouter（免费模型）", baseUrl: "https://openrouter.ai/api/v1", model: "z-ai/glm-5.3:free", cors: false, note: "免费：模型名带 :free 后缀才免费，20 次/分、50 次/天；邮箱注册、不绑卡；免费清单常轮换且单个模型常被上游限流（429），限流时换其他 :free 模型（如 nvidia/nemotron-3-ultra-550b-a55b:free、google/gemma-4-26b-a4b-it:free）；默认代理模式" },
  { id: "gemini", name: "Google AI Studio（Gemini 免费）", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-3.8-flash", cors: false, note: "免费：Gemini Flash 系列有免费额度（限额以 AI Studio 内显示为准，免费层内容可能用于改进产品）；Google 账号注册、不绑卡；需能访问 Google 的网络；默认代理模式" },
  { id: "siliconflow", name: "硅基流动 SiliconFlow（免费）", baseUrl: "https://api.siliconflow.cn/v1", model: "Qwen/Qwen3-8B", cors: false, note: "免费：国内站有 $0 免费小模型（如 Qwen3-8B，质量有限）；手机号注册、不绑卡；默认代理模式" },
  { id: "modelscope", name: "魔搭 ModelScope（免费）", baseUrl: "https://api-inference.modelscope.cn/v1", model: "ZhipuAI/GLM-4.7-Flash", cors: false, note: "免费：约 2000 次/天、单模型 500 次/天（魔力值计量）；阿里云账号实名/手机号注册、不绑卡；默认代理模式；也可改 Qwen/Qwen3.8-27B" },
  { id: "spark", name: "讯飞星火", baseUrl: "https://spark-api-open.xf-yun.com/v1", model: "generalv3.5", cors: false, note: "模型名以讯飞控制台为准，可改；建议走代理" },
  { id: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", cors: true, note: "需能访问 OpenAI 的网络" },
  { id: "mclaw", name: "移动云 MClaw", baseUrl: "https://ai.yun.139.com/api/llm/102001/v1", model: "huoshan_glm_5_3", cors: false, note: "非官方接口，Key 以移动云盘为准；直连跨域，默认代理模式；模型名可改" },
  { id: "custom", name: "自定义（OpenAI 兼容接口）", baseUrl: "", model: "", cors: false, note: "填任意兼容 /chat/completions 的服务" }
];
function providerName(id) {
  var p = PROVIDERS.filter(function (x) { return x.id === id; })[0];
  return p ? p.name : id;
}
/* 多配置存储 dengmi_llms {list,currentId}；旧单配置 dengmi_llm 自动迁移为第一条 */
function llmStore() {
  var st = store("dengmi_llms");
  if (st && Array.isArray(st.list)) return st;
  var old = store("dengmi_llm");
  if (old && (old.key || old.baseUrl)) {
    var item = { id: "c" + Date.now(), name: providerName(old.provider) || "我的配置",
                 provider: old.provider || "custom", baseUrl: old.baseUrl || "",
                 model: old.model || "", key: old.key || "", mode: old.mode || "direct" };
    st = { list: [item], currentId: item.id };
    store("dengmi_llms", st);
    return st;
  }
  return { list: [], currentId: "" };
}
function saveLlmStore(st) {
  store("dengmi_llms", st);
  var cur = st.list.filter(function (x) { return x.id === st.currentId; })[0] || st.list[0];
  if (cur) store("dengmi_llm", { provider: cur.provider, baseUrl: cur.baseUrl, model: cur.model, key: cur.key, mode: cur.mode });
  else { try { localStorage.removeItem("dengmi_llm"); } catch (e) {} }
}
function llmCfg() {
  var st = llmStore();
  var cur = st.list.filter(function (x) { return x.id === st.currentId; })[0] || st.list[0];
  return cur || { provider: "deepseek", baseUrl: PROVIDERS[0].baseUrl, model: PROVIDERS[0].model, key: "", mode: "direct" };
}
/* 测试/调用失败分类提示 */

/* 模型输出 JSON 容错提取：剥思考标签/markdown围栏，平衡括号找对象，修尾逗号/单引号/中文引号 */
function extractJSON(txt) {
  if (!txt) return null;
  var t = String(txt).replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/<thinking>[\s\S]*?<\/thinking>/gi, "");
  var fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  var cands = [];
  if (fence) cands.push(fence[1]);
  cands.push(t);
  for (var ci = 0; ci < cands.length; ci++) {
    var c = cands[ci], start = c.indexOf("{");
    while (start >= 0) {
      var depth = 0, inStr = false, escCh = false, end = -1;
      for (var i = start; i < c.length; i++) {
        var ch = c[i];
        if (inStr) {
          if (escCh) escCh = false;
          else if (ch === "\\") escCh = true;
          else if (ch === '"') inStr = false;
        } else if (ch === '"') inStr = true;
        else if (ch === "{") depth++;
        else if (ch === "}") { depth--; if (depth === 0) { end = i; break; } }
      }
      if (end < 0) break;
      var raw = c.slice(start, end + 1);
      var tries = [raw,
        raw.replace(/,\s*([}\]])/g, "$1"),
        raw.replace(/,\s*([}\]])/g, "$1").replace(/[\u201c\u201d]/g, '"').replace(/'/g, '"')];
      for (var ti = 0; ti < tries.length; ti++) {
        try { var v = JSON.parse(tries[ti]); if (v && typeof v === "object") return v; } catch (e) {}
      }
      start = c.indexOf("{", start + 1);
    }
  }
  return null;
}
/* 调模型并解析JSON：解析失败自动重试一次（强调只输出JSON），仍失败带原文摘要抛错 */
function callLLMJSON(cfg, messages, maxTokens, onDelta) {
  return callLLM(cfg, messages, maxTokens, onDelta).then(function (txt) {
    var r = extractJSON(txt);
    if (r) return r;
    var retry = messages.concat([{ role: "user", content: "上次输出无法解析为JSON。请重新回答：禁止思考过程、禁止解释文字、禁止markdown代码块，只输出一个JSON对象本身。" }]);
    return callLLM(cfg, retry, maxTokens, onDelta).then(function (txt2) {
      var r2 = extractJSON(txt2);
      if (r2) return r2;
      var raw = String(txt2 || txt || "").replace(/\s+/g, " ").trim().slice(0, 300);
      throw new Error("模型未按 JSON 输出（已自动重试一次）。模型原文摘要：" + (raw || "（空）"));
    });
  });
}
function llmErrHint(err, cfg) {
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
    return "上游接口故障（502/503）：多为模型服务商网关超时或临时故障，不是本站问题。稍后重试；反复出现请换快模型或备用配置。";
  if (/超时|timed?\s*out|AbortError|504/i.test(m))
    return "模型响应超时：推理型模型（如 huoshan_glm_5_3）思考久、首字慢。已改流式输出边生成边显示；仍超时请重试，或换快模型（如 deepseek 系列）/在设置里多存一条备用配置切换。";
  if (/响应不是 JSON/.test(m))
    return "接口返回的不是 JSON：Base URL 可能填错（应填到 /chat/completions 之前那一段），或上游网关返回了错误页。";
  return "检查 Base URL、模型名、Key 与余额后重试。";
}

function viewSettings() {
  setTitle("模型设置"); navOn("settings");
  var st = llmStore();
  var editingId = ""; /* 空=新增 */
  app.innerHTML = crumb([["模型设置"]]) + "<h1>大模型接入设置</h1>" +
    '<p class="lede">本站不绑定任何一家模型：可添加<b>多个渠道配置</b>（各自的 Key），选一条设为当前，智能作答与 AI 出谜就用当前配置的额度。' +
    "<b>Key 只存在你这台设备的浏览器本地（localStorage），不上传本站服务器</b>；代理模式下 Key 经本站 Workers 转发给模型厂商，只过路、不落盘、不记录。</p>" +
    '<h2>我的配置</h2><div id="cfgList"></div>' +
    '<h2 id="formTitle">添加新配置</h2>' +
    '<form class="toolbar" id="sf" style="align-items:start">' +
    '<div class="field grow"><label for="cfgName">配置名称</label><input type="text" id="cfgName" placeholder="如：移动云主力 / DeepSeek 备用"></div>' +
    '<div class="field grow"><label for="prov">渠道</label><select id="prov">' +
      PROVIDERS.map(function (p) { return '<option value="' + p.id + '">' + esc(p.name) + "</option>"; }).join("") +
      '</select><span class="meta" id="provNote"></span></div>' +
    '<div class="field grow"><label for="baseUrl">接口地址 Base URL</label><input type="text" id="baseUrl" placeholder="https://…/v1"></div>' +
    '<div class="field grow"><label for="model">模型名</label><input type="text" id="model" placeholder="如 deepseek-chat"></div>' +
    '<div class="field grow"><label for="key">API Key</label><input type="password" id="key" placeholder="sk-…" autocomplete="off"></div>' +
    '<div class="field"><label for="mode">调用模式</label><select id="mode">' +
      '<option value="direct">直连（浏览器→厂商）</option>' +
      '<option value="proxy">代理（经本站 Workers）</option></select>' +
      '<span class="meta">直连失败（跨域）时改代理</span></div>' +
    '<div class="btnrow" style="margin:0"><button class="btn" type="submit" id="saveBtn">保存并设为当前</button>' +
    '<button class="btn plain" type="button" id="testBtn">测试连接</button>' +
    '<button class="btn plain" type="button" id="newBtn">清空表单（新增）</button></div>' +
    '<div class="feedback" id="sfb" style="flex-basis:100%"></div></form>' +
    "<h2>说明</h2><ul class=\"points\">" +
    "<li>没有 Key 也能查：AI 解谜助手的站内检索、方法库、题库都不需要模型。</li>" +
    "<li>可存多个 Key 轮换：一条额度用完或接口故障时，在上方列表点「设为当前」切换即可。</li>" +
    "<li>移动云 MClaw 预设地址 https://ai.yun.139.com/api/llm/102001/v1（少 /v1 会报“资源不存在”），直连跨域请用代理模式；非官方接口，Key 以移动云盘为准。</li>" +
    "<li>免费渠道预设（Groq/OpenRouter/Gemini/硅基流动/魔搭/Z.AI）据 awesome-free-ai-apis 清单 2026-12-10 核实版整理，免费额度与模型清单常变，以各平台控制台为准；注册拿 Key 后填入即可，多存几条轮换防限流。</li>" +
    "<li>费用由你所选厂商按其规则计，每次作答/出谜约一次对话调用；建议用免费额度或设消费上限。</li>" +
    "<li>换设备/清浏览器数据后 Key 会消失，需重新填；不要在公共电脑保存 Key。</li></ul>";
  var prov = document.getElementById("prov"), fb = document.getElementById("sfb");
  function note() {
    var p = PROVIDERS.filter(function (x) { return x.id === prov.value; })[0];
    document.getElementById("provNote").textContent = p ? p.note : "";
  }
  function fillForm(c) {
    document.getElementById("cfgName").value = c ? (c.name || "") : "";
    prov.value = c ? c.provider : "deepseek";
    document.getElementById("baseUrl").value = c ? c.baseUrl : PROVIDERS[0].baseUrl;
    document.getElementById("model").value = c ? c.model : PROVIDERS[0].model;
    document.getElementById("key").value = c ? c.key : "";
    document.getElementById("mode").value = c ? c.mode : "direct";
    document.getElementById("formTitle").textContent = c ? "编辑配置：" + (c.name || providerName(c.provider)) : "添加新配置";
    document.getElementById("saveBtn").textContent = c ? "保存修改" : "保存并设为当前";
    note();
  }
  prov.onchange = function () {
    var p = PROVIDERS.filter(function (x) { return x.id === prov.value; })[0];
    if (p && p.id !== "custom") {
      document.getElementById("baseUrl").value = p.baseUrl;
      document.getElementById("model").value = p.model;
      document.getElementById("mode").value = p.cors ? "direct" : "proxy";
    }
    note();
  };
  function readForm() {
    return { name: document.getElementById("cfgName").value.trim(),
             provider: prov.value, baseUrl: document.getElementById("baseUrl").value.trim().replace(/\/$/, ""),
             model: document.getElementById("model").value.trim(),
             key: document.getElementById("key").value.trim(), mode: document.getElementById("mode").value };
  }
  function maskKey(k) { return k ? k.slice(0, 3) + "…" + k.slice(-3) : "（未填）"; }
  function renderList() {
    var box = document.getElementById("cfgList");
    if (!st.list.length) { box.innerHTML = '<p class="meta">暂无配置，在下方添加第一条。</p>'; return; }
    box.innerHTML = "<table><thead><tr><th>名称</th><th>渠道</th><th>模型</th><th>模式</th><th>Key</th><th>状态</th><th>操作</th></tr></thead><tbody>" +
      st.list.map(function (c) {
        var cur = c.id === st.currentId;
        return "<tr><td>" + esc(c.name || providerName(c.provider)) + "</td><td>" + esc(providerName(c.provider)) +
          "</td><td>" + esc(c.model) + "</td><td>" + (c.mode === "proxy" ? "代理" : "直连") +
          "</td><td>" + esc(maskKey(c.key)) + "</td><td>" + (cur ? "<b>当前使用</b>" : "—") + "</td>" +
          '<td><button class="btn plain" type="button" data-act="use" data-id="' + c.id + '"' + (cur ? " disabled" : "") + ">设为当前</button> " +
          '<button class="btn plain" type="button" data-act="edit" data-id="' + c.id + '">编辑</button> ' +
          '<button class="btn plain" type="button" data-act="test" data-id="' + c.id + '">测试</button> ' +
          '<button class="btn plain" type="button" data-act="del" data-id="' + c.id + '">删除</button></td></tr>';
      }).join("") + "</tbody></table>";
    box.querySelectorAll("button[data-act]").forEach(function (b) {
      b.onclick = function () {
        var c = st.list.filter(function (x) { return x.id === b.getAttribute("data-id"); })[0];
        if (!c) return;
        var act = b.getAttribute("data-act");
        if (act === "use") { st.currentId = c.id; saveLlmStore(st); renderList();
          fb.className = "feedback show ok"; fb.textContent = "已切换当前配置：" + (c.name || providerName(c.provider)); }
        else if (act === "edit") { editingId = c.id; fillForm(c);
          document.getElementById("sf").scrollIntoView(); }
        else if (act === "del") {
          st.list = st.list.filter(function (x) { return x.id !== c.id; });
          if (st.currentId === c.id) st.currentId = st.list.length ? st.list[0].id : "";
          if (editingId === c.id) { editingId = ""; fillForm(null); }
          saveLlmStore(st); renderList();
          fb.className = "feedback show ok"; fb.textContent = "已删除配置：" + (c.name || providerName(c.provider));
        }
        else if (act === "test") { testCfg(c); }
      };
    });
  }
  function testCfg(c) {
    if (!c.key || !c.baseUrl || !c.model) { fb.className = "feedback show bad"; fb.textContent = "先填接口地址、模型名和 Key。"; return; }
    fb.className = "feedback show info"; fb.textContent = "测试中（" + (c.name || providerName(c.provider)) + "）…";
    callLLM(c, [{ role: "user", content: "只回复两个字：收到" }], 512) /* 推理模型思考也占 token，测试额度给足防 content 为空误判 */.then(function (t) {
      fb.className = "feedback show ok"; fb.textContent = "连接成功，模型回复：" + t.slice(0, 60);
    }).catch(function (err) {
      fb.className = "feedback show bad";
      fb.textContent = "连接失败：" + err.message + "。" + llmErrHint(err, c);
    });
  }
  document.getElementById("sf").onsubmit = function (e) {
    e.preventDefault(); var c = readForm();
    if (!c.name) c.name = providerName(c.provider);
    if (editingId) {
      st.list = st.list.map(function (x) { return x.id === editingId ? Object.assign({}, x, c) : x; });
    } else {
      c.id = "c" + Date.now() + Math.floor(Math.random() * 1000);
      st.list.push(c); st.currentId = c.id;
    }
    saveLlmStore(st); renderList();
    fb.className = "feedback show ok";
    fb.innerHTML = c.key ? '已保存。去 <a href="#/solve">AI 解谜助手</a> 试试。' : "已保存（未填 Key，智能作答暂不可用，站内检索照常）。";
    editingId = ""; fillForm(null);
  };
  document.getElementById("newBtn").onclick = function () { editingId = ""; fillForm(null); };
  document.getElementById("testBtn").onclick = function () { testCfg(readForm()); };
  fillForm(null);
  renderList();
}

/* ---------- LLM 调用与校验 ---------- */
/* 流式渲染：思考过程与正文原文先行显示，完成后由结构化解析替换 */
function streamRender(id) {
  var last = 0;
  return function (content, reasoning) {
    var now = Date.now();
    if (now - last < 80 && content) return;
    last = now;
    var el = document.getElementById(id);
    if (!el) return;
    el.hidden = false;
    el.textContent = (reasoning && !content ? "思考中…\n" + reasoning.slice(-600) : content);
    el.scrollTop = el.scrollHeight;
  };
}
/* LLM 调用：传 onDelta 时优先流式（边生成边渲染，推理模型不再整段干等）；
   流式在出字前失败自动回退非流式一次。错误带上游状态码与响应摘要。 */
function llmSnippet(t) { return String(t || "").replace(/\s+/g, " ").trim().slice(0, 200); }
/* content 可能是字符串或分段数组；推理模型 content 常为空、文本只在 reasoning(_content) */
function llmText(v) {
  if (!v) return "";
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map(function (x) {
    return typeof x === "string" ? x : (x && (x.text || x.content) || "");
  }).join("");
  return "";
}
function llmReasoning(o) { return o ? llmText(o.reasoning_content || o.reasoning) : ""; }
function callLLM(cfg, messages, maxTokens, onDelta) {
  /* OpenRouter 推理模型思考占额度：抑制思考强度且不回传思考，防 max_tokens 被思考耗尽写不到 JSON。
     只对 OpenRouter 发送；其他渠道不认识该参数，上游报错时自动去掉重试（见下方 catch）。 */
  var useReasoning = cfg.provider === "openrouter" || /openrouter\.ai/i.test(cfg.baseUrl || "");
  function attempt(stream, withReasoning) {
    var url, payload;
    if (cfg.mode === "proxy") {
      url = "/api/llm";
      payload = { baseUrl: cfg.baseUrl, model: cfg.model, key: cfg.key,
                  messages: messages, max_tokens: maxTokens || 600, stream: !!stream };
    } else {
      url = cfg.baseUrl + "/chat/completions";
      payload = { model: cfg.model, messages: messages, temperature: 0.8,
                  max_tokens: maxTokens || 600, stream: !!stream };
    }
    if (withReasoning) payload.reasoning = { effort: "low", exclude: true };
    var ctrl = ("AbortController" in window) ? new AbortController() : null;
    var idleMs = stream ? 90000 : 150000, timer = null;
    function arm(stop) {
      if (!ctrl) return;
      clearTimeout(timer);
      if (!stop) timer = setTimeout(function () { ctrl.abort(); }, idleMs);
    }
    arm();
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + cfg.key },
      body: JSON.stringify(payload),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      var ct = ((res.headers && res.headers.get("Content-Type")) || "").toLowerCase();
      if (stream && res.ok && res.body && res.body.getReader && ct.indexOf("text/event-stream") >= 0)
        return readSSE(res, arm, onDelta);
      return res.text().then(function (txt) {
        clearTimeout(timer);
        var j; try { j = JSON.parse(txt); }
        catch (e) {
          throw new Error("响应不是 JSON（HTTP " + res.status + "）" +
            (llmSnippet(txt) ? "：" + llmSnippet(txt) : ""));
        }
        if (!res.ok) {
          var em = (j.error && (j.error.message || j.error)) || j.message || ("HTTP " + res.status);
          if (typeof em !== "string") em = JSON.stringify(em);
          throw new Error(em + "（HTTP " + res.status + "）");
        }
        var msg = j.choices && j.choices[0] && j.choices[0].message;
        var content = llmText(msg && msg.content);
        var reasoning = llmReasoning(msg);
        /* content 为空但有思考过程：判通并回退用 reasoning（作答/出谜再从中提取 JSON） */
        if (!content && reasoning) { if (onDelta) onDelta("", reasoning); return reasoning; }
        if (!content) throw new Error("模型未返回内容" +
          (llmSnippet(txt) ? "，响应摘要：" + llmSnippet(txt) : "（响应为空）"));
        if (onDelta) onDelta(content, reasoning);
        /* content 里没 JSON 而思考里有完整 JSON 时也能提取：正文在前、思考附后 */
        return reasoning ? content + "\n" + reasoning : content;
      });
    }, function (err) {
      clearTimeout(timer);
      if (err && err.name === "AbortError")
        throw new Error("请求超时：模型长时间无响应（HTTP 504）");
      throw err;
    });
  }
  function readSSE(res, arm, onDelta) {
    var reader = res.body.getReader(), dec = new TextDecoder();
    var buf = "", content = "", reasoning = "", sawData = false;
    function handleLine(line) {
      line = line.trim();
      if (line.indexOf("data:") !== 0) return;
      var data = line.slice(5).trim();
      if (!data || data === "[DONE]") return;
      var j; try { j = JSON.parse(data); } catch (e) { return; }
      if (j.error) throw new Error(((j.error.message || j.error) + "") + "（流式中途报错）");
      var d = j.choices && j.choices[0] && j.choices[0].delta;
      if (!d) return;
      sawData = true;
      var rd = llmReasoning(d), cd = llmText(d.content);
      if (rd) reasoning += rd;
      if (cd) content += cd;
      if (onDelta && (cd || rd)) onDelta(content, reasoning);
    }
    function pump() {
      return reader.read().then(function (r) {
        if (r.done) {
          arm(true);
          if (buf) buf.split("\n").forEach(handleLine);
          /* 只有思考过程也判通：回退 reasoning，作答/出谜从中提取 JSON */
          if (!content && reasoning) return reasoning;
          if (!content) throw new Error(sawData
            ? "模型未返回内容（流式只有空分片）"
            : "模型未返回内容（流式无数据）");
          return reasoning ? content + "\n" + reasoning : content;
        }
        arm();
        buf += dec.decode(r.value, { stream: true });
        var lines = buf.split("\n");
        buf = lines.pop();
        lines.forEach(handleLine);
        return pump();
      }, function (err) {
        if (err && err.name === "AbortError")
          throw new Error("请求超时：模型长时间无新输出（HTTP 504）" +
            (content ? "，已收到部分内容" : ""));
        throw err;
      });
    }
    return pump();
  }
  function tryAttempt(stream) {
    return attempt(stream, useReasoning).catch(function (err) {
      /* 上游不认识 reasoning 参数：去掉后重试一次 */
      if (useReasoning && !got && /reasoning|unknown.*(parameter|field)|unrecognized/i.test(String((err && err.message) || err)))
        return attempt(stream, false);
      throw err;
    });
  }
  if (!onDelta) return tryAttempt(false);
  var got = false, userOnDelta = onDelta;
  onDelta = function (c, r) { if (c || r) got = true; userOnDelta(c, r); };
  return tryAttempt(true).catch(function (err) {
    /* 已出字后失败不回退（避免重复计费/重复输出）；出字前失败回退非流式 */
    if (got) throw err;
    return tryAttempt(false);
  });
}
function validateRiddle(r) {
  var errs = [];
  if (!r.face || !r.answer) errs.push("谜面或谜底为空");
  var faceSet = {}, i, ch;
  for (i = 0; i < (r.face || "").length; i++) faceSet[r.face[i]] = 1;
  for (i = 0; i < (r.answer || "").length; i++) { ch = r.answer[i]; if (faceSet[ch]) errs.push("面底相犯：底含面中字「" + ch + "」"); }
  if (r.category && /(打一字|\d+笔字)/.test(r.category) && norm(r.answer).length !== 1) errs.push("谜目为一字但谜底不是一字");
  return errs;
}


/* 解析校验（u44–u46 错误分类）：逐段映射完整性 / 操作词覆盖 / 整句联想报警 */
function validateAnalysis(face, cat, r) {
  var errs = [];
  var steps = Array.isArray(r.steps) ? r.steps : [];
  if (!steps.length) errs.push("无逐段扣合 steps，疑整句联想定案（u44）");
  var covered = steps.map(function (st) { return norm(st.segment || ""); }).join("");
  var f = norm(face);
  var missing = f.split("").filter(function (ch, i) {
    return f.indexOf(ch) === i && covered.indexOf(ch) < 0;
  });
  if (steps.length && missing.length)
    errs.push("谜面字未逐段映射（抛荒）：" + missing.join("、"));
  var ops = ["头", "会", "合", "去", "入"];
  var stepText = steps.map(function (st) {
    return (st.operation || "") + (st.detail || "");
  }).join("");
  var opMissing = ops.filter(function (w) {
    return f.indexOf(w) >= 0 && stepText.indexOf(w) < 0;
  });
  if (steps.length && opMissing.length)
    errs.push("操作词未交代操作含义：" + opMissing.join("、") + "（u45）");
  if (!r.reassembly) errs.push("缺重组验证（部件如何拼回谜底）");
  var val = r.validation || {};
  if (val["面底不犯"] === false || val["双向覆盖"] === false || val["唯一性"] === false)
    errs.push("模型自报校验未全过（面底不犯/双向覆盖/唯一性）");
  return errs;
}

/* ---------- AI 出谜（辅助） ---------- */
function viewAI(qs) {
  setTitle("AI 出谜"); navOn("ai");
  var cfg = llmCfg(), selM = qs.get("m") || "";
  app.innerHTML = crumb([["AI 出谜"]]) + "<h1>AI 出谜（辅助）</h1>" +
    '<p class="lede">按选定方法与难度，让你接入的大模型实时出一道灯谜。提示词注入该法算子要点与面底不犯等规则，' +
    '前端自动校验，不合格提示重出。核心功能是<a href="#/solve">AI 解谜助手</a>，出谜为辅助练习。</p>' +
    (cfg.key ? "" : '<div class="notice">尚未配置大模型。先去 <a href="#/settings">模型设置</a> 选渠道填 Key（只存本机）；' +
      '没有 Key 可以先用 <a href="#/solve">AI 解谜助手</a> 的站内检索。</div>') +
    '<form class="toolbar" id="af">' +
    '<div class="field grow"><label for="am">出题方法</label><select id="am"><option value="">随机方法</option>' +
      D.classes.map(function (c) { return '<optgroup label="' + esc(c.name) + '">' + c.methods.map(function (m) {
        return '<option value="' + m + '"' + (selM === m ? " selected" : "") + ">" + esc(unitById[m].title) + "</option>"; }).join("") + "</optgroup>"; }).join("") +
      "</select></div>" +
    '<div class="field"><label for="ad">难度</label><select id="ad">' +
      [1,2,3,4,5].map(function (n) { return '<option value="' + n + '"' + (n === 2 ? " selected" : "") + ">" + n + " 星</option>"; }).join("") +
      "</select></div>" +
    '<div class="field"><label for="ac">谜目</label><select id="ac">' +
      ["打一字", "打二字", "打一成语", "打一地名", "不限"].map(function (c) { return "<option>" + c + "</option>"; }).join("") +
      "</select></div>" +
    '<button class="btn" type="submit" id="genBtn"' + (cfg.key ? "" : " disabled") + ">出题</button></form>" +
    '<div id="aiFlow"></div>';
  document.getElementById("af").onsubmit = function (e) {
    e.preventDefault();
    var mId = document.getElementById("am").value;
    if (!mId) {
      var all = []; D.classes.forEach(function (c) { all = all.concat(c.methods); });
      mId = all[Math.floor(Math.random() * all.length)];
    }
    var diff = +document.getElementById("ad").value, cat = document.getElementById("ac").value;
    var u = unitById[mId], flow = document.getElementById("aiFlow");
    flow.innerHTML = '<div class="notice">正在用「' + esc(u.title) + "」出题（" + esc(cfg.model) +
"），流式输出边生成边显示…</div>" + '<pre class="streambox" id="genStream" hidden></pre>';
    var sys = "你是灯谜制谜专家。严格按指定方法出谜。输出要求：禁止输出思考过程，禁止解释文字，禁止markdown代码块，只输出一个JSON对象本身。" +
      "硬规则：面底不犯（谜底不得含谜面中任何字）；谜目与谜底字数/类别匹配；别解成立、扣合唯一；谜面通顺不抛荒。";
    var user = "方法：" + u.title + "（" + u.summary + "）" +
      (u.io ? "操作：" + u.io.operation + "；线索词：" + u.io.cueWords.join("/") + "；校验：" + u.io.validation + "。" : "") +
      "难度：" + diff + "/5。谜目：" + cat + "。" +
      '输出 JSON：{"face":"谜面","category":"谜目","answer":"谜底","explain":"扣合说明（逐字扣合）"}';
    callLLMJSON(cfg, [{ role: "system", content: sys }, { role: "user", content: user }], 2000, streamRender("genStream"))
      .then(function (r) {
        r.methods = [mId]; r.difficulty = diff;
        var errs = validateRiddle(r);
        if (errs.length) {
          flow.innerHTML = '<div class="notice">这道题未通过自动校验：' + esc(errs.join("；")) +
            "。谜面「" + esc(r.face) + "」谜底「" + esc(r.answer) + "」。请点出题重试。</div>";
          return;
        }
        flow.innerHTML = '<div class="riddlebox"><div class="cat">谜目：' + esc(r.category || cat) +
          " · 方法：" + esc(methodName(mId)) + " · 难度 " + "★".repeat(diff) +
          '</div><div class="face">' + esc(r.face) + "</div>" +
          '<div class="answerline"><input type="text" id="aiAns" placeholder="输入你的谜底" autocomplete="off" aria-label="谜底">' +
          '<button class="btn" id="aiSubmit">提交</button><button class="btn plain" id="aiReveal">看答案</button></div>' +
          '<div class="feedback" id="aiFb"></div></div>';
        var fb = document.getElementById("aiFb");
        function finish(ok, msg) {
          fb.className = "feedback show " + (ok ? "ok" : "bad");
          fb.innerHTML = msg + "<br>谜底：<b>" + esc(r.answer) + "</b>　扣合：" + esc(r.explain || "") +
            "<br>方法：" + tags(r.methods) +
            ' <button type="button" class="btn plain small" id="aiSave">收藏此题</button>';
          document.getElementById("aiSave").onclick = function () {
            saveAnswer({ face: r.face, cat: r.category || cat, answer: r.answer, explain: r.explain || "",
              methodChain: [methodName(mId)], alternativeReading: "", source: "ai-generated", correct: null, note: "" });
            fb.innerHTML += " 已收藏到本机。";
          };
        }
        document.getElementById("aiSubmit").onclick = function () {
          var v = norm(document.getElementById("aiAns").value);
          if (!v) { fb.className = "feedback show info"; fb.textContent = "先输入谜底再提交。"; return; }
          finish(v === norm(r.answer), v === norm(r.answer) ? "答对了。" : "不对。");
        };
        document.getElementById("aiReveal").onclick = function () { finish(false, "已看答案。"); };
      })
      .catch(function (err) {
        flow.innerHTML = '<div class="notice">出题失败：' + esc(err.message) + "。" + esc(llmErrHint(err, cfg)) +
          ' 可检查 <a href="#/settings">模型设置</a>（Key/模型名/调用模式），或稍后重试。</div>';
      });
  };
}

/* ---------- 使用说明 ---------- */
function viewHelp() {
  setTitle("使用说明"); navOn("help");
  app.innerHTML = crumb([["使用说明"]]) + "<h1>使用说明</h1>" +
    "<h2>本站定位</h2><p>辅助答题资料站：存放全部猜谜方法与大题库，核心是<b>AI 解谜助手</b>——" +
    "把方法与题库的经验检索出来辅助作答，不是闯关游戏。</p>" +
    "<h2>怎么查</h2><ul class=\"points\">" +
    "<li><b>AI 解谜助手</b>：输入谜面+谜目（可整句粘贴），站内检索线索词/迁移信号/对应表候选方法、" +
    "字谜+歇后语+例谜相似条目（原题命中直接给谜底与来源），并用汉字库离线校验笔画、部件重合与谐音线索；" +
    "接入自己的大模型后，以《中文灯谜解题手册·01》提示词为基底、按标准解析模板（纪昀例为标杆）检索增强作答，" +
    "结果经面底不犯/字数/笔画/逐段映射自动校验，存疑会标注。作答可收藏/纠错并导出 JSON。</li>" +
    "<li><b>方法库</b>：七大类 40 法 + 谜格体系 + 理论单元（含错题复盘 u44–u47），每法含算子、线索词、例谜与关系跳转。</li>" +
    "<li><b>题库</b>：字谜/歇后语/例谜三 tab 全量分页浏览与搜索，字谜可按 human/gen 来源筛选；" +
    "手册 29 例状态如实标注（用户给定/推断/待核候选），待核不冒充确解。</li>" +
    "<li><b>AI 出谜（辅助）</b>：按方法/难度实时出谜练习。</li></ul>" +
    "<h2>数据加载方式</h2><ul class=\"points\">" +
    "<li>大题库分片存放（每片 2000 条），首屏不加载；解谜检索/题库搜索时并行取分片，题库浏览只取当前页所在分片。</li>" +
    "<li>取过的分片由 Service Worker 运行时缓存，之后离线可用；清浏览器数据后需重新加载。</li></ul>" +
    "<h2>数据来源与许可证</h2>" +
    "<table><tr><th>数据</th><th>规模</th><th>来源与许可证</th></tr>" +
    "<tr><td>字谜</td><td>27,415 条（去重后；human 20,292 + gen 7,123）</td>" +
    "<td>CC-Riddle（github.com/pku0xff/CC-Riddle），<b>CC BY-NC-SA 4.0，仅非商业使用</b>，须署名、相同方式共享；human 为人工谜、gen 为生成谜</td></tr>" +
    "<tr><td>汉字部件/拼音/部首</td><td>与下合并共 16,863 字</td>" +
    "<td>Make Me a Hanzi dictionary.txt（github.com/skishore/makemeahanzi），<b>LGPL v3+</b></td></tr>" +
    "<tr><td>汉字笔画/繁体、歇后语</td><td>汉字 16,142 字源数据；歇后语 14,032 条</td>" +
    "<td>chinese-xinhua（github.com/pwxcoo/chinese-xinhua），仓库 MIT；原注数据为网上抓取整理、无商业目的、侵权删除</td></tr>" +
    "<tr><td>对应表</td><td>516 条线索</td><td>自整理：地支生肖/天干/五行生克/地名简称与城市别称/年龄别称/借代集/简繁示例</td></tr>" +
    "<tr><td>手册例谜</td><td>29 例</td><td>《中文灯谜解题手册·01》：3 用户给定 / 19 推断 / 7 待核（候选非确解）；" +
    "与 20 条实测确认答案冲突处已标注以实测为准</td></tr>" +
    "<tr><td>方法知识库</td><td>89 单元 / 172 关系 / 65 自检题</td>" +
    "<td>灯谜知识库（19 个来源结构化概括，非原文转载）；100 法 51–100 未到，不自行补全</td></tr>" +
    "<tr><td>BiRdQA</td><td>未收录</td><td>中文谜语多选 QA 数据集（AAAI 2022，论文称中文 8,751 条）；" +
    "官方获取需填申请表单，无公开直下渠道，故未收录；拿到后使用前需向作者确认许可证</td></tr></table>" +
    "<h2>添加到桌面（PWA）</h2><ul class=\"points\">" +
    "<li>安卓 Chrome：菜单 →「添加到主屏幕/安装应用」，桌面会出现灯笼图标，全屏打开，离线可查已缓存数据。</li>" +
    "<li>iPhone Safari：分享按钮 →「添加到主屏幕」。</li></ul>" +
    "<h2>隐私</h2><ul class=\"points\">" +
    "<li>收藏/纠错、模型设置（含 Key）只存在本机浏览器 localStorage，不上传服务器；清浏览器数据即清除。</li>" +
    "<li>代理模式下 Key 经本站 Workers 转发给模型厂商，只过路不落盘；介意的话用直连模式。</li></ul>" +
    "<h2>方法知识库来源清单</h2><ol>" + D.sources.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ol>";
}
/* ---------- 路由（旧闯关路由重定向到查阅页） ---------- */
function route() {
  var hash = location.hash || "#/";
  var parts = hash.slice(2).split("?");
  var path = parts[0], qs = new URLSearchParams(parts[1] || "");
  window.scrollTo(0, 0);
  if (path === "") viewHome();
  else if (path === "solve" || path === "search") viewSolve(qs);
  else if (path === "methods" || path === "library") viewMethods(qs);
  else if (path.indexOf("unit/") === 0) viewUnit(path.slice(5));
  else if (path === "bank") viewBank(qs);
  else if (path === "method") { /* 旧按法刷题 → 题库按法筛选 */
    location.hash = "#/bank" + (qs.get("m") ? "?m=" + qs.get("m") : ""); return; }
  else if (path === "play" || path === "wrong") { location.hash = "#/bank"; return; }
  else if (path === "ai") viewAI(qs);
  else if (path === "settings") viewSettings();
  else if (path === "help") viewHelp();
  else viewHome();
}
window.addEventListener("hashchange", route);
route();
if ("serviceWorker" in navigator) {
  window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
}
})();
