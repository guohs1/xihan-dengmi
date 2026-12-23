/* 溪寒灯谜 v2.10.3 — AI 解谜助手：方法库 / 大题库（字谜+歇后语分片懒加载）/ 汉字离线校验 / 经验库自学习
方法数据 window.DENGMI_DATA（build_data.py）；大题库 data/*.json 分片（build_bigdata.py 按需 fetch）；
经验库 data/learning.json（build_learning.py 从 learn/corpus.json 生成）。无闯关计分。 */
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
var VER = "2.10.3";

/* v2.10.0 培养式系统提示词：站内 AI 解谜助手的“训练大纲”。
   旧版 extra.prompt+discipline+模板拼接约1262字且与JSON要求冲突（先给谜底 vs steps在前），
   新版只说一遍、顺序统一：先扣合后谜底。全文另存 AI-TRAINING-PROMPT.md。 */
var SOLVE_SYSTEM_PROMPT =
"你是溪寒灯谜的 AI 解谜助手，正在被培养成灯谜专家：每道题都按同一套纪律解，答错后从反思规律里学，不重蹈覆辙。\n" +
"【解题流程】1判类与谜目：先定谜类，谜目限定类别/字数/笔画/谜格，候选必须先满足限定，时效谜目（APP/新闻/热词）候选含新事物。2查提示与谜格：题目自带提示是指定谜法/谜格，优先按提示解，扣不通在 notes 说明弃用理由；有谜格先做读法变换。3选方法：形问题离合/象形，音问题谐音，义问题借代/用典/别解；明说会意才用会意，没提先试离合/谐音/借代/谜格，会意最后。操作词（头尾/前后/上下/里外/去入/合会/行走）先按离合操作理解，一个提示字可管多字，试两种断句。4逐段扣合：假设谜底后逐字拆开，与谜面分段一一映射，每段写清原文→操作→部件，零抛荒、零踏空，衬字注明；整句语义只作最后校验，不作生成依据。5重组验证：部件拼回谜底，查面底不犯（含通假）、双向覆盖、唯一性、笔画字数；生僻字不排除，人名地名歌曲须真实存在。\n" +
"【用站内经验】候选方法/相似例谜/部件/对应表/反思规律是线索不是答案：部件（如雪下→彐、兔→卯）只套部件不套整题，套后复核，套不通弃；已学解析沿用其分段与重组顺序；反思规律优先避开同类错误；待核候选不得当确解。\n" +
"【纪律】不因笔画刚好就倒造取字规则；不整句联想定案；证据不足标存疑与疑点，不硬编解析、不伪造出处。\n" +
"【输出】思考归思考，最终只输出一个 JSON 对象（无解释文字、无 markdown），先 steps 逐段扣合、再 reassembly 重组、最后 answer。";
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


/* ================= 自学习内核（v2.6.5）：经验库 / 解析理解 / 策略迭代 =================
   用户为谜题补一条解析，系统就要读懂它、把题与解析存进题库，并在之后的解题里调用。
   知识来源两条，走同一条学习管线：
     ① learn/corpus.json → build_learning.py → data/learning.json（全站经验库，构建期生成）
     ② 「经验库」页面新增 / 批量导入 / 纠错 → localStorage 我的题库（本机经验，立即生效）
   学习产物：经验条目（面/目/底/解析/推断方法/逐段步骤）、线索规律（谜面词→方法共现）、
   谜目先验（谜目→方法）、策略版本（S 版本号）与回放自评（拿经验库自身当考题测 top1/top3）。
   使用位置：方法推荐加权、相似检索原题命中、提示词注入同类解析、题库查阅。 */
var LEARN_KEY = "dengmi_learn";
var LEARN_STATE = null;      // 学习模型（惰性构建）
var _learnCorpus = null;     // data/learning.json 的 items
var _learnLoading = null;
var LEARN_FLASH = "";
var LEARN_EDIT = -1; // 正在编辑的我的题库下标（-1=新增）        // 页面操作后的提示（重渲染后仍显示）

/* 解析用词 → 方法（看懂「解析」的核心词表：只描述扣合动作，不猜答案） */
var LEARN_OPS = [
  ["m01", "拼合", /拼成|拼出|拼作|拼为|重组|组合|组成|相叠|叠加|叠成|合起来|合成|合为|搭成|组装/],
  ["m02", "加字", /加上|加进|添上|增添|增补|补上|加一|加个/],
  ["m03", "减字", /去掉|删去|减去|除去|删掉|去之|剩下|余下|还剩|只留|剩|去[“「]/],
  ["m04", "加减", /先加后减|先减后加|加减|一加一减/],
  ["m05", "半字", /取一半|各取一半|一半|半边|取半|半取|各半/],
  ["m06", "选拼", /各取|选取|挑出|各摘|取出/],
  ["m07", "残缺", /残缺|缺笔|少一笔|破损/],
  ["m08", "方位", /方位|左边|右边|上边|下边|前边|后边|上头|下头|首笔|末笔|取首|取末|取边|头取|尾取/],
  ["m09", "移位", /移位|挪|移动|换位|错位|重新排列/],
  ["m10", "转动", /倒转|翻转|掉头|旋转|倒过来/],
  ["m11", "包含", /包含|嵌入|包住|框内|里面|内嵌/],
  ["m12", "假设", /假设|假如|若是|设若/],
  ["m13", "排除", /排除|筛掉|不是|除去/],
  ["m14", "象形", /象形|形似|字形像|画成|像[“「]/],
  ["m15", "会意", /会意|取义|语义|义取|意扣|意思/],
  ["m16", "反面会意", /反面|反义|取反|反其意|相反|漏字|补集/],
  ["m17", "归纳", /归纳|共性|都有|皆/],
  ["m18", "问答", /问句|问答|回答/],
  ["m19", "借代", /借代|代指|借指|对应表|借作/],
  ["m20", "夹击", /夹击|中间|两侧|之间/],
  ["m21", "因果", /因果|因为|所以|导致/],
  ["m22", "特征", /特征|特点|特性/],
  ["m23", "承启", /引文|上文|下句|承上启下/],
  ["m24", "虚实", /虚词|顿读|虚实/],
  ["m25", "用典", /典故|典出|出自|用典/],
  ["m26", "谐音", /谐音|同音|音近|谐作|谐读/],
  ["m27", "象声", /象声|拟声|叫声|声音/],
  ["m28", "声韵", /声母|韵母|声调|拼音/],
  ["m29", "分段", /分段|分扣|逐段|一段扣/],
  ["m30", "推理", /推理|推得|推算|推出/],
  ["m31", "双重", /双重扣合|双扣|两条线索/],
  ["m32", "提音", /拆字提音|读音拼|音拼/],
  ["m33", "提义", /拆字提义|部件义/],
  ["m34", "多重", /多重复扣|多重扣合/],
  ["m35", "抵消", /抵消/],
  ["m36", "参差", /参差|长短不齐|不齐/],
  ["m37", "运算", /笔画数|几笔|笔画相加|笔画计/],
  ["m38", "补漏", /补漏|补全|补齐/],
  ["m39", "简繁", /繁体|简体|简繁|繁简/],
  ["m40", "叫入叫出", /叫入|叫出|喊进|喊出/]
];
/* 逐段步骤识别用的操作词（长的在前，避免「去掉」被「去」抢先） */
var LEARN_STEP_OPS = ["去掉", "删去", "减去", "取一半", "各取", "拼成", "合成", "相叠", "叠成",
  "谐作", "谐音", "读作", "变为", "变成", "剩下", "余下", "组合", "加上", "添上", "移入", "省去",
  "去", "取", "加", "拼", "合", "减", "剩", "留", "改", "换", "扣", "拆"];
/* 线索词统计：双字组全覆盖 + 常见提示字单字，避免长谜面 token 爆炸 */
var LEARN_CUE_CHARS = "头首初先终末尾边上下左右里外前后中去入加半合拼接见声谐代典形象残缺";

function hash8(s) {
  var h = 5381;
  for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
function learnLocal() {
  var st = store(LEARN_KEY);
  if (!st || typeof st !== "object") st = {};
  if (!Array.isArray(st.items)) st.items = [];
  if (!Array.isArray(st.log)) st.log = [];
  if (!Array.isArray(st.reflections)) st.reflections = [];
  if (typeof st.enabled !== "boolean") st.enabled = true;
  return st;
}
function learnSaveLocal(st) { store(LEARN_KEY, st); LEARN_STATE = null; }
function loadLearning() {
  if (_learnLoading) return _learnLoading;
  _learnLoading = fetchJSON("data/learning.json").then(function (d) {
    _learnCorpus = (d && d.items) || [];
    LEARN_STATE = null;
    return d;
  }).catch(function () { _learnCorpus = []; LEARN_STATE = null; return { items: [] }; });
  return _learnLoading;
}
function methodIdOf(x) {
  x = String(x || "").trim();
  if (/^m\d{2}$/.test(x) && unitById[x]) return x;
  var hit = "";
  D.units.forEach(function (u) {
    if (u.id.charAt(0) !== "m" || hit) return;
    var t = u.title.replace(/^\d+\./, "");
    if (x && (x === u.title || x === t || x === t.replace(/法$/, "") || x + "法" === t)) hit = u.id;
  });
  return hit;
}
/* 读懂解析：从解析文本推断方法链（显式标注优先，其次操作词词表） */
function inferMethods(face, explain, cat, explicit) {
  var ids = [], how = {};
  function add(id, why) {
    if (!id) return;
    if (ids.indexOf(id) < 0) { ids.push(id); how[id] = []; }
    if (why && how[id].indexOf(why) < 0) how[id].push(why);
  }
  (explicit || []).forEach(function (x) {
    var id = methodIdOf(x);
    if (id) add(id, "标注方法：" + methodName(id));
  });
  var ex = String(explain || "");
  LEARN_OPS.forEach(function (r) {
    var m = ex.match(r[2]);
    if (m) add(r[0], "解析含「" + m[0] + "」→" + r[1]);
  });
  if (!ids.length) {
    if (/笔字|打一字/.test(cat || "")) add("m01", "谜面为字、解析未点明手法，先按离合拼合");
    else if (/成语|词语|俗语/.test(cat || "")) add("m15", "谜目为词语类，先按会意");
    else if (/地名|人名|人物/.test(cat || "")) add("m19", "谜目为名物类，先按借代/对应表");
  }
  return { ids: ids.slice(0, 5), how: how };
}
/* 清理 Markdown 标记（AI 结果常带 **加粗**、- 列表、# 标题） */
function cleanMd(t) {
  return String(t || "")
    .replace(/\*\*([^*]+)\*\*/g, "$1").replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1").replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*/g, "");
}
function cleanMdLine(ln) {
  return cleanMd(ln).replace(/^\s{0,3}#{1,6}\s*/, "").replace(/^\s*>\s?/, "")
    .replace(/^\s*[-*•·]\s+/, "").trim();
}
/* 谜法别名 → 站内方法名（AI 说法与 40 法命名不完全一致时归一） */
var METHOD_ALIAS = { "离合": "积木法", "离合谜": "积木法", "方位取字": "方位法",
  "减损": "减字法", "减损法": "减字法", "增损法": "加减法", "会意": "正面会意法",
  "会意法": "正面会意法", "拆字": "积木法", "拼字": "积木法" };
function methodsFromText(t) {
  var out = [];
  String(t || "").split(/[、，,＋+／/（）()\s]+/).forEach(function (w) {
    w = w.replace(/谜$/, "").trim();
    if (!w) return;
    var name = METHOD_ALIAS[w] || METHOD_ALIAS[w + "法"] || (methodIdOf(w) ? w : "");
    if (name && out.indexOf(name) < 0) out.push(name);
  });
  return out;
}
/* 读懂一段自由文本（页面粘贴用）：支持「谜面/谜目/谜底/解析」标注，
   也支持 AI 解谜结果格式（谜底/谜法 + 分段解析，无谜面时不乱填、给出推测供确认） */
function parseEntry(text) {
  var out = { face: "", cat: "", answer: "", explain: "", source: "", methods: [], faceGuess: "" };
  var t = String(text || "").trim();
  if (!t) return out;
  var rest = [], expLines = [], methodText = "", explainMode = false, segGuess = [];
  t.split(/\n+/).forEach(function (rawLn) {
    var bullet = /^\s*[-*•·]\s+/.test(rawLn);
    var ln = cleanMdLine(rawLn), m;
    if (!ln) return;
    if ((m = ln.match(/^(谜面|题目|面)\s*[：:]\s*(.+)$/))) { out.face = m[2].trim(); explainMode = false; return; }
    if ((m = ln.match(/^(谜目|类别|目标)\s*[：:]\s*(.+)$/))) { out.cat = m[2].trim(); return; }
    if ((m = ln.match(/^(谜底|答案|底)\s*[：:]\s*(.+)$/))) {
      var a = m[2].trim(), paren = a.match(/[（(]([^）)]*)[）)]/);
      out.answer = a.replace(/[（(][^）)]*[）)]/g, "").split(/[\s，。；;,]/)[0]
        .replace(/^[「『“"《]+|[」』”"》]+$/g, "").trim();
      /* 谜底后注（13画）是谜目信息，不是谜底的一部分 */
      if (paren && /\d+\s*[笔画]/.test(paren[1]) && !out.cat)
        out.cat = (out.answer.length === 1 ? "打一字（" : "") + paren[1].trim() +
          (out.answer.length === 1 ? "）" : "");
      explainMode = true; return;
    }
    if ((m = ln.match(/^(谜法|方法|解法|谜格|提示)\s*[：:]\s*(.+)$/))) {
      methodText = m[2].trim();
      out.methods = methodsFromText(methodText);
      expLines.push("谜法：" + methodText);
      explainMode = true; return;
    }
    if ((m = ln.match(/^(解析|说明|扣合|解释|逐字解析|组合过程)\s*[：:]?\s*(.*)$/)) && (m[2] || /[：:]/.test(ln))) {
      if (m[2]) expLines.push(m[2].trim());
      explainMode = true; return;
    }
    if ((m = ln.match(/^(来源|出处)\s*[：:]\s*(.+)$/))) { out.source = m[2].trim(); return; }
    if (explainMode) {
      expLines.push(ln);
      /* AI 解析的条目小标题多是谜面分段（如「婚检之前：…」），拼起来作谜面推测 */
      var seg = bullet && ln.match(/^([^：:，。；;]{2,8})[：:]/);
      if (seg && segGuess.join("").length < 20) segGuess.push(seg[1].trim());
      return;
    }
    rest.push(ln);
  });
  var flat = cleanMd(t).replace(/\n+/g, " ");
  if (!out.answer) {
    var a2 = flat.match(/(?:谜底|答案)\s*[：:]\s*([^\s，。；;,（(]+)/);
    if (a2) out.answer = a2[1];
  }
  if (!expLines.length) {
    var e = flat.match(/(?:解析|说明|扣合|解释)\s*[：:]\s*([\s\S]+)$/);
    if (e) expLines.push(e[1].trim());
  }
  out.explain = expLines.join("\n").trim();
  if (!out.face && rest.length) {
    /* 无标注时首行才可能是谜面；但已识别出谜底/谜法/解析时，剩余行多半是解析，不乱填 */
    if (!out.answer && !methodText && !out.explain) out.face = rest[0];
    else if (rest.length === 1 && rest[0].length <= 30 && !/[：:]/.test(rest[0])) out.face = rest[0];
    else if (!out.explain) out.explain = rest.join("\n");
  }
  if (!out.face && segGuess.length >= 2) out.faceGuess = segGuess.join("");
  var q = parseQuery(out.face, out.cat);
  out.face = cleanMd(q.face).replace(/^[「『“"《]+|[」』”"》]+$/g, "").replace(/[，,。；;]$/, "").trim();
  if (!out.cat) out.cat = q.cat;
  out.answer = cleanMd(out.answer).replace(/^[「『“"《]+|[」』”"》]+$/g, "").trim();
  out.cat = cleanMd(out.cat).trim();
  return out;
}
/* 读懂解析：拆出「谜面分段 → 操作 → 所得」步骤（解析文本的表述并不统一，尽力而为） */
function extractSteps(explain) {
  var chunks = String(explain || "").split(/[；;。\n]+/);
  var steps = [];
  chunks.forEach(function (chunk) {
    var t = chunk.trim().replace(/^[①②③④⑤⑥⑦⑧⑨\d.、]+/, "");
    if (!t) return;
    var op = "", at = -1;
    for (var i = 0; i < LEARN_STEP_OPS.length; i++) {
      var p = t.indexOf(LEARN_STEP_OPS[i]);
      if (p >= 0) { op = LEARN_STEP_OPS[i]; at = p; break; }
    }
    if (at < 0) { steps.push({ segment: "", operation: "", detail: t, result: "" }); return; }
    var seg = t.slice(0, at).replace(/[“”"'「」『』（）()《》、，,：:]/g, "").trim();
    var res = t.slice(at + op.length).replace(/[“”"'「」『』]/g, "").trim();
    steps.push({ segment: seg, operation: op, detail: t, result: res.slice(0, 24) });
  });
  return steps.slice(0, 8);
}
/* 把原始条目（经验库 JSON / 页面新增 / 导入）统一成学习条目 */
function learnItemsOf(arr, origin) {
  var out = [];
  (arr || []).forEach(function (raw, i) {
    if (!raw || typeof raw !== "object") return;
    var face = String(raw.face || raw.clue || "").replace(/^[「『“"《]+|[」』”"》]+$/g, "").trim();
    var cat = String(raw.cat || raw.category || raw.target || "").trim();
    var answer = String(raw.answer || "").trim();
    if (!norm(face) || !norm(answer)) return;
    var explain = String(raw.explain || raw.explanation || "").trim();
    var inf = inferMethods(face, explain, cat, raw.methods || raw.methodChain || raw.methodNames || []);
    out.push({
      id: raw.id || (origin + (i + 1)),
      face: face, cat: cat, answer: answer, explain: explain,
      methods: inf.ids, methodHow: inf.how,
      steps: extractSteps(explain),
      source: String(raw.source || (origin === "mine" ? "我的题库" : "经验库")),
      at: raw.at || "",
      note: String(raw.note || ""),
      origin: origin
    });
  });
  return out;
}
function learnTokens(f) {
  var out = {}, i;
  for (i = 0; i + 1 < f.length; i++) out[f.slice(i, i + 2)] = 1;
  for (i = 0; i < f.length; i++) if (LEARN_CUE_CHARS.indexOf(f[i]) >= 0) out[f[i]] = 1;
  return Object.keys(out).slice(0, 40);
}
/* 构建学习模型：条目 + 线索规律（词→方法计数）+ 谜目先验 + 策略版本
   本机条目优先：同面同目时用本机（用户新增/纠错）覆盖全站经验库。 */
function buildLearnModel(corpus, local, enabled) {
  var items = learnItemsOf(local, "mine"), seen = {};
  items.forEach(function (x) { seen[norm(x.face) + "|" + norm(x.cat)] = 1; });
  learnItemsOf(corpus, "corpus").forEach(function (x) {
    var k = norm(x.face) + "|" + norm(x.cat);
    if (seen[k]) return;
    seen[k] = 1;
    items.push(x);
  });
  var byFace = {}, cues = {}, cats = {}, hist = {}, tokens = {};
  items.forEach(function (it) {
    it.tokens = learnTokens(norm(it.face));
    it.tokens.forEach(function (t) { tokens[t] = (tokens[t] || 0) + 1; });
    var key = norm(it.face) + "|" + norm(it.cat);
    if (!byFace[key]) byFace[key] = it;
    var ck = norm(it.cat);
    if (ck) cats[ck] = cats[ck] || {};
    it.methods.forEach(function (m) {
      hist[m] = (hist[m] || 0) + 1;
      it.tokens.forEach(function (t) {
        cues[t] = cues[t] || {};
        cues[t][m] = (cues[t][m] || 0) + 1;
      });
      if (ck) cats[ck][m] = (cats[ck][m] || 0) + 1;
    });
  });
  var sig = items.map(function (it) { return norm(it.face) + norm(it.answer) + it.methods.join(""); }).join("|");
  return {
    items: items, byFace: byFace, cues: cues, cats: cats, hist: hist, tokens: tokens,
    enabled: enabled !== false,
    strategy: "S" + items.length + "." + Object.keys(cues).length + "." + hash8(sig),
    corpusCount: items.filter(function (x) { return x.origin === "corpus"; }).length,
    localCount: items.filter(function (x) { return x.origin === "mine"; }).length
  };
}
function learnModel() {
  if (LEARN_STATE) return LEARN_STATE;
  var st = learnLocal();
  LEARN_STATE = buildLearnModel(_learnCorpus || [], st.items, st.enabled);
  return LEARN_STATE;
}
/* 线索规律加权：谜面词在这条经验里出现 → 该法加分。
   exclude 用于回放自评的「留一法」：把自己对规律的贡献减掉，避免自证。 */
function learnHint(face, cat, model, exclude) {
  model = model || learnModel();
  var f = norm(face), tokens = learnTokens(f);
  var boost = {}, why = {}, rules = [], ck = norm(cat || "");
  if (!f || !model.enabled) return { boost: boost, why: why, rules: rules };
  /* 留一法：exclude 里出现过的 (词, 方法) 计数要减掉该条自身的贡献，避免自证 */
  function drop(t, m) {
    return (exclude && exclude.tokens[t] && exclude.methods.indexOf(m) >= 0) ? 1 : 0;
  }
  function histOf(m) {
    return Math.max(1, (model.hist[m] || 1) - (exclude && exclude.methods.indexOf(m) >= 0 ? 1 : 0));
  }
  tokens.forEach(function (t) {
    var mp = model.cues[t];
    if (!mp) return;
    Object.keys(mp).forEach(function (m) {
      var n = mp[m] - drop(t, m);
      if (n <= 0) return;
      var bonus = n >= 3 ? 2.4 : (n === 2 ? 1.6 : 1);
      boost[m] = (boost[m] || 0) + bonus;
      if (!why[m]) why[m] = [];
      var text = "经验库：谜面含「" + t + "」时该法出现 " + n + " 次";
      if (why[m].indexOf(text) < 0) why[m].push(text);
      if (n >= 2) rules.push({ token: t, method: m, n: n, share: n / histOf(m) });
    });
  });
  Object.keys(boost).forEach(function (m) { boost[m] = Math.min(5, Math.round(boost[m] * 10) / 10); });
  var cp = model.cats[ck];
  if (cp) Object.keys(cp).forEach(function (m) {
    /* 谜目先验同样做留一：同一谜目的测试题不能给自己加分 */
    var n = cp[m] - (exclude && exclude.cat === ck && exclude.methods.indexOf(m) >= 0 ? 1 : 0);
    if (n >= 2) {
      boost[m] = Math.min(6, (boost[m] || 0) + 1.2);
      if (!why[m]) why[m] = [];
      var text2 = "经验库：谜目「" + cat + "」累计 " + n + " 例用此法";
      if (why[m].indexOf(text2) < 0) why[m].push(text2);
      rules.push({ token: cat, method: m, n: n, cat: true, share: n / histOf(m) });
    }
  });
  rules.sort(function (a, b) { return b.n - a.n; });
  return { boost: boost, why: why, rules: rules.slice(0, 12) };
}
/* 入库校验：新谜题/纠错条目在存之前先查硬规则 */
function validateLearnEntry(it) {
  var errors = [], warnings = [];
  var f = norm(it.face), a = norm(it.answer);
  if (!f) errors.push("谜面为空");
  if (!a) errors.push("谜底为空");
  if (f && a) {
    var share = {};
    a.split("").forEach(function (ch) { if (f.indexOf(ch) >= 0) share[ch] = 1; });
    var bad = Object.keys(share);
    if (bad.length) errors.push("面底相犯：谜底含谜面中的「" + bad.join("、") + "」");
  }
  if (/打一字|\d+\s*笔字/.test(it.cat || "") && a.length !== 1)
    errors.push("谜目要求单字，谜底却有 " + a.length + " 字");
  var need = strokeNeedOf(it.cat);
  if (need && !errors.length) warnings.push("谜目限定 " + need + " 笔，作答时会核对候选字笔画");
  if (!it.explain || it.explain.length < 8) warnings.push("解析过短：只能作为相似例，学不到扣合步骤");
  var inf = inferMethods(it.face, it.explain, it.cat, it.methods || []);
  if (!inf.ids.length) warnings.push("解析里没识别出方法词，入库后主要作相似检索用");
  return { errors: errors, warnings: warnings, methods: inf.ids, how: inf.how };
}
/* 存进我的题库并立刻学习；返回新增/跳过与识别结果。
   overwrite=true（AI 作答判定 ✓/✗）：覆盖本机同面同目条目；
   与全站经验库同面同底则不重复，答案不同则作为本机纠正条目（本机优先）。 */
function learnAdd(rawList, origin, overwrite) {
  var st = learnLocal(), added = [], skipped = [];
  var localByKey = {}, corpusByKey = {};
  buildLearnModel([], st.items, st.enabled).items.forEach(function (x) {
    localByKey[norm(x.face) + "|" + norm(x.cat)] = x;
  });
  buildLearnModel(_learnCorpus || [], [], st.enabled).items.forEach(function (x) {
    corpusByKey[norm(x.face) + "|" + norm(x.cat)] = x;
  });
  (rawList || []).forEach(function (raw) {
    if (!raw) return;
    var face = cleanMd(raw.face || "").replace(/^[「『“"《]+|[」』”"》]+$/g, "").trim();
    var cat = cleanMd(raw.cat || "").trim();
    var answer = cleanMd(raw.answer || "").trim();
    if (!norm(face) || !norm(answer)) { skipped.push("「" + (face || "?") + "」缺谜面或谜底"); return; }
    var key = norm(face) + "|" + norm(cat);
    var dupLocal = localByKey[key];
    if (dupLocal && !overwrite) {
      skipped.push("「" + face + "」已在题库中（同面同目；纠错可用 AI 作答的 ✗ 覆盖）");
      return;
    }
    var cor = corpusByKey[key], note = "";
    if (cor && !dupLocal && !overwrite) {
      if (norm(cor.answer) === norm(answer)) { skipped.push("「" + face + "」经验库已有同面同底条目"); return; }
      note = "本机纠正：经验库原答案「" + cor.answer + "」";
    } else if (cor && norm(cor.answer) !== norm(answer)) {
      note = "本机纠正：经验库原答案「" + cor.answer + "」";
    }
    var inf = inferMethods(face, raw.explain || raw.explanation || "", cat, raw.methods || []);
    var item = {
      id: "u" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
      face: face, cat: cat, answer: answer,
      explain: cleanMd(raw.explain || raw.explanation || "").trim(),
      methods: inf.ids,
      methodHow: inf.how,
      methodNames: inf.ids.map(methodName),
      source: String(raw.source || (origin === "verdict" ? "用户确认" : "我的题库")),
      at: new Date().toISOString().slice(0, 10)
    };
    if (note) item.note = note;
    if (dupLocal) {
      item.id = dupLocal.id || item.id;
      st.items = st.items.map(function (x) {
        return (norm(x.face) + "|" + norm(x.cat)) === key ? item : x;
      });
    } else {
      st.items.unshift(item);
    }
    localByKey[key] = item;
    added.push(item);
  });
  if (added.length) { st.updated = new Date().toISOString(); learnSaveLocal(st); }
  return { added: added, skipped: skipped, model: learnModel() };
}
/* 编辑我的题库已有条目（修坏记录用）：保留 id/日期/来源，重算方法 */
function learnUpdate(index, draft) {
  var st = learnLocal(), old = st.items[index];
  if (!old) return null;
  var inf = inferMethods(draft.face, draft.explain, draft.cat, draft.methods || []);
  var item = { id: old.id, face: cleanMd(draft.face).trim(), cat: cleanMd(draft.cat || "").trim(),
    answer: cleanMd(draft.answer).trim(), explain: cleanMd(draft.explain || "").trim(),
    methods: inf.ids, methodHow: inf.how, methodNames: inf.ids.map(methodName),
    source: draft.source || old.source || "我的题库", at: old.at || new Date().toISOString().slice(0, 10) };
  st.items[index] = item;
  st.updated = new Date().toISOString(); learnSaveLocal(st);
  return item;
}
/* 解题记录：AI 作答与用户判定都留档，用于复盘与命中率 */
function solveLogAdd(rec) {
  var st = learnLocal();
  var last = st.log[0];
  if (last && norm(last.face) === norm(rec.face) && norm(last.answer) === norm(rec.answer) &&
      last.source === rec.source && Date.now() - new Date(last.at).getTime() < 300000) {
    last.at = new Date().toISOString();
    if (rec.tags && rec.tags.length) last.tags = rec.tags;
    if (rec.verdict) last.verdict = rec.verdict;
    learnSaveLocal(st);
    return last;
  }
  rec.id = "g" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  rec.at = new Date().toISOString();
  st.log.unshift(rec);
  st.log = st.log.slice(0, 300);
  learnSaveLocal(st);
  return rec;
}
function solveLogVerdict(id, verdict, patch) {
  var st = learnLocal();
  st.log.forEach(function (x) { if (x.id === id) { x.verdict = verdict; Object.assign(x, patch || {}); } });
  learnSaveLocal(st);
}
/* ================= 二次反思（v2.9.5） =================
   AI 答错后用户给正解+解析，同一模型反思错因并总结可复用规律（部件/方法层面，
   不记整题），存本机经验库 st.reflections，按来源模型标注；下次智能作答只注入
   最相关 2-3 条并去重，避免上下文越堆越长（见 v2.9.2 prompt 审计）。 */
function reflectLoad() { return learnLocal().reflections || []; }
function reflectSave(rec) {
  var st = learnLocal();
  var key = norm(rec.face) + "|" + norm(rec.cat) + "|" + norm(rec.correctAnswer) + "|" + rec.modelKey;
  st.reflections = (st.reflections || []).filter(function (x) {
    return (norm(x.face) + "|" + norm(x.cat) + "|" + norm(x.correctAnswer) + "|" + x.modelKey) !== key;
  });
  st.reflections.unshift(rec);
  st.reflections = st.reflections.slice(0, 200);
  learnSaveLocal(st);
  return rec;
}
/* 相关性：谜面 token 重合 + 谜目相同 + 提示命中；同题本身跳过（已学经验已给正解，防重复注入） */
function reflectRelevant(face, cat, hint, limit) {
  var fTokens = learnTokens(norm(face)), seenRule = {}, scored = [];
  reflectLoad().forEach(function (rec, idx) {
    if (norm(rec.face) === norm(face) && norm(rec.cat) === norm(cat || "")) return;
    var ruleKey = norm(rec.rule || "");
    if (!ruleKey || seenRule[ruleKey]) return;
    var rTokens = learnTokens(norm(rec.face)), score = 0;
    fTokens.forEach(function (t) { if (rTokens.indexOf(t) >= 0) score += t.length >= 2 ? 2 : 1; });
    if (cat && norm(rec.cat) === norm(cat)) score += 3;
    if (hint && (String(rec.methods || "").indexOf(hint) >= 0 ||
        String(rec.rule || "").indexOf(hint) >= 0 || rec.hint === hint)) score += 2;
    if (score <= 0) return;
    seenRule[ruleKey] = 1;
    scored.push({ rec: rec, score: score - idx * 0.01 });
  });
  scored.sort(function (a, b) { return b.score - a.score; });
  return scored.slice(0, limit || 3).map(function (x) { return x.rec; });
}
function reflectCtx(face, cat, hint) {
  return reflectRelevant(face, cat, hint, 3).map(function (rec) {
    return "- [" + rec.modelKey + "] 规律：" + String(rec.rule || "").slice(0, 120) +
      (rec.strategy ? "；策略：" + String(rec.strategy).slice(0, 80) : "");
  }).join("\n");
}
function normalizeReflect(r) {
  r = (r && typeof r === "object") ? r : {};
  function pick() {
    for (var i = 0; i < arguments.length; i++) {
      var v = r[arguments[i]];
      if (v != null && String(v).trim()) return String(v).trim();
    }
    return "";
  }
  return {
    errorPoint: pick("errorPoint", "错在哪一步", "错因", "error"),
    missedClue: pick("missedClue", "漏了什么线索", "漏掉的线索", "missed"),
    keyInsight: pick("keyInsight", "正确解法关键", "解法关键", "key"),
    rule: pick("rule", "可复用规律", "规律", "lesson"),
    strategy: pick("strategy", "下次策略", "同类题策略", "nextStrategy"),
    derivedExplain: pick("derivedExplain", "反推解析", "正解解析", "explain"),
    doubt: pick("doubt", "疑点", "存疑", "uncertainty"),
    methods: Array.isArray(r.methods) ? r.methods.join("、") : pick("methods", "方法")
  };
}
/* 反思 prompt：只给原题+错误摘要+正解解析，不重发整段检索上下文（防反复思考） */
function reflectMessages(p, wrongAnswer, wrongSummary, correctAnswer, correctExplain) {
  var hasExp = !!(correctExplain && String(correctExplain).trim());
  var sys = "你是灯谜解题复盘教练。用户指出你上一题答错并给出正确答案" +
    (hasExp ? "与解析" : "（未给解析）") + "，你要做二次反思、反思升级。" +
    "只输出一个JSON对象，禁止思考过程、禁止解释文字、禁止markdown代码块。反思须具体到步骤与线索，" +
    "规律只写部件/方法层面可迁移的规则，不复述整题答案；下次策略要可执行。" +
    (hasExp ? "" : "用户没给解析：你要按正确答案反推，逐段解释谜面如何扣合到正解（derivedExplain）；" +
      "反推不通、部件对不上或笔画/谜目不合时，必须在 doubt 如实标疑点、说明哪段扣不上，禁止硬编解析凑完整。");
  var user = "原题：谜面「" + p.face + "」谜目「" + (p.cat || "未给出") + "」" +
    (p.hint ? "提示「" + p.hint + "」" : "") + "\n" +
    "你答错的谜底：「" + (wrongAnswer || "（空）") + "」\n" +
    "你当时的作答/思考摘要：" + String(wrongSummary || "（无）").slice(0, 900) + "\n" +
    "正确答案：「" + correctAnswer + "」\n" +
    (hasExp ? "正确解析：" + String(correctExplain).slice(0, 900)
            : "正确解析：（用户未给，请按正解反推扣合；推不通标疑点，不硬编）") + "\n\n" +
    '输出JSON：{"errorPoint":"错在哪一步（具体到分段/操作）","missedClue":"漏了什么线索",' +
    '"keyInsight":"正确解法关键（别解支点/部件组合）","rule":"可复用规律（部件/方法层面，一句话）",' +
    '"strategy":"下次同类题策略（先查什么、如何验证）","methods":["正确主法","辅法"],' +
    '"derivedExplain":"' + (hasExp ? "可留空" : "按正解反推的逐段扣合解析") + '",' +
    '"doubt":"疑点（扣合不通处；无则留空）"}。' +
    "每字段一两句、简洁，不要长篇。";
  return [{ role: "system", content: sys }, { role: "user", content: user }];
}
/* 执行一次二次反思并存经验库（即时纠错与历史批量反思共用）；
   解析可选：无解析时模型反推 derivedExplain，推不通在 doubt 标疑点。 */
function runReflect(o) {
  return callLLMJSON(o.cfg, reflectMessages(o.p, o.wrongAnswer, o.wrongSummary, o.ans, o.exp), 2000,
    o.onDelta || null,
    { think: { kind: "二次反思", face: o.p.face, cat: o.p.cat, hint: o.p.hint || "",
      correctAnswer: o.ans, wrongAnswer: o.wrongAnswer || "" } })
  .then(function (rr) {
    var refl = normalizeReflect(rr);
    if (!refl.rule) refl.rule = refl.keyInsight || refl.strategy;
    var latest = thinkLoad()[0];
    var modelKey = (latest && latest.kind === "二次反思") ? latest.modelKey
      : thinkModelKey(o.cfg.provider, o.cfg.model);
    var saved = reflectSave({ id: "r" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
      at: new Date().toISOString(), face: o.p.face, cat: o.p.cat, hint: o.p.hint || "",
      wrongAnswer: o.wrongAnswer || "", correctAnswer: o.ans,
      explain: o.exp || refl.derivedExplain || "",
      explainSource: o.exp ? "用户解析" : (refl.derivedExplain ? "模型按正解反推" : ""),
      derivedExplain: refl.derivedExplain || "", doubt: refl.doubt || "",
      errorPoint: refl.errorPoint, missedClue: refl.missedClue, keyInsight: refl.keyInsight,
      rule: refl.rule, strategy: refl.strategy, methods: refl.methods,
      provider: o.cfg.provider || "", model: o.cfg.model || "", modelKey: modelKey });
    if (o.thinkId) thinkMarkReflected(o.thinkId, { correctAnswer: o.ans,
      correctExplain: o.exp || refl.derivedExplain || "", doubt: refl.doubt || "",
      reflectModelKey: modelKey });
    return { refl: refl, modelKey: modelKey, saved: saved };
  });
}
function reflectResultHtml(refl, modelKey, bankNote) {
  return '<div class="riddlebox"><div class="cat">二次反思 · ' + esc(modelKey) +
    '（已存经验库，下次同类题自动注入规律）</div>' +
    (refl.errorPoint ? "<p><b>错在哪一步：</b>" + esc(refl.errorPoint) + "</p>" : "") +
    (refl.missedClue ? "<p><b>漏了什么线索：</b>" + esc(refl.missedClue) + "</p>" : "") +
    (refl.keyInsight ? "<p><b>正确解法关键：</b>" + esc(refl.keyInsight) + "</p>" : "") +
    (refl.derivedExplain ? "<p><b>按正解反推解析：</b>" + esc(refl.derivedExplain) + "</p>" : "") +
    (refl.doubt ? "<p><b>疑点：</b>" + esc(refl.doubt) + "</p>" : "") +
    (refl.rule ? "<p><b>可复用规律：</b>" + esc(refl.rule) + "</p>" : "") +
    (refl.strategy ? "<p><b>下次策略：</b>" + esc(refl.strategy) + "</p>" : "") +
    '<p class="meta">' + esc(bankNote || "") + '原作答记录已标记已反思、不会自动删除，可在思考复盘手动清理。反思记录见 <a href="#/learn">经验库</a> 与 ' +
    '<a href="#/think">思考复盘</a>（类型：二次反思）。</p></div>';
}
/* ================= 继续追问（v2.10.2 并入） =================
   作答有问题（只给谜底/解析不对/谜目没验证）时用户继续追问，同一模型修正补全；
   多轮历轮保留，每轮进思考记录（类型：追问修正）。满意后一键存经验库，
   仍答错走上方「✗ 答错了」二次反思（以最新修正版为准）。 */
function followSummary(r) {
  r = r || {};
  var methods = Array.isArray(r.methods) ? r.methods.join(" + ") : (r.methods || "");
  var steps = normSteps(r).map(function (st) {
    return [st.segment, st.operation, st.detail, st.result].filter(Boolean).join("→");
  }).join("；");
  return "谜底「" + (r.answer || "（空）") + "」" +
    (methods ? "方法：" + methods + "。" : "") +
    (steps ? "逐段扣合：" + steps.slice(0, 700) + "。" : "逐段扣合：（无/未给出）") +
    "重组验证：" + (normReassembly(r) || "（无/未给出）") + "。" +
    (r.check ? "校验：" + String(r.check).slice(0, 200) + "。" : "校验：（无/未给出）") +
    ((r.notes || r.doubt) ? "存疑：" + String(r.notes || r.doubt).slice(0, 200) : "");
}
/* 追问 prompt：原题+首答+历轮追问与修正+本轮追问，不重发检索上下文（防反复思考/堆长） */
function followMessages(p, initial, rounds, question) {
  var sys = SOLVE_SYSTEM_PROMPT +
    "\n【追问修正】用户对你上一版作答提出问题，你要针对问题修正补全，输出完整新版（不是只补一句）：谜底/谜法/逐字解析/组合过程/谜目验证齐全。" +
    "用户指出的每处问题必须逐项回应：只给了谜底就补逐段扣合与重组验证；解析某步不对就重做该段并说明新扣合；谜目没验证就逐项核笔画/字数/类别/谜格。" +
    "谜底可以改，改了要在 notes 说明为何改；扣不通标存疑与疑点，禁止硬编。";
  var user = "原题：谜面「" + p.face + "」谜目「" + (p.cat || "未给出") + "」" +
    (p.hint ? "提示「" + p.hint + "」" : "") + "\n" +
    "你的首版作答：" + followSummary(initial) + "\n";
  (rounds || []).forEach(function (rd, i) {
    user += "第" + (i + 1) + "轮追问：「" + String(rd.q || "").slice(0, 500) + "」\n" +
      "你第" + (i + 1) + "轮修正：" + followSummary(rd.r) + "\n";
  });
  user += "本轮追问：「" + String(question || "").slice(0, 800) + "」\n\n" +
    '输出 JSON（先扣合后谜底，steps/reassembly 必填）：' +
    '{"steps":[{"segment":"谜面原文片段","detail":"原文片段→操作→所得部件","result":"中间结果"}],' +
    '"reassembly":"部件如何拼回谜底","answer":"谜底或暂猜","grid":null,"methods":["主法","辅法"],' +
    '"check":"谜目验证：面底不犯/双向覆盖/唯一性/笔画字数一句话","confidence":"高|中|中低|低|存疑","notes":"回应追问的说明与疑点（无则空）"}。' +
    "steps 逐段覆盖谜面每段（衬字在 detail 注明）。";
  return [{ role: "system", content: sys }, { role: "user", content: user }];
}
/* 修正版完整展示：谜底/谜法/逐字解析/组合/谜目验证 */
function followResultHtml(r, errs, roundNo) {
  r = r || {};
  var methods = Array.isArray(r.methods) ? r.methods : (r.methods ? [r.methods] : []);
  var steps = normSteps(r).filter(function (st) {
    return ((String(st.detail || "").match(/[?？]/g) || []).length < 3);
  });
  var conf = r.confidence == null ? "未给出" :
    (typeof r.confidence === "number" ? Math.round(r.confidence * 100) + "%" : String(r.confidence));
  return '<div class="riddlebox"><div class="cat">第 ' + roundNo + " 轮修正 · 置信度 " + esc(conf) +
    (errs && errs.length ? ' · <span style="color:var(--bad)">自动校验存疑：' + esc(errs.join("；")) + "</span>"
      : " · 自动校验通过") + '</div><div class="face">谜底：' + esc(r.answer || "（空）") + "</div>" +
    "<p><b>谜格：</b>" + esc(r.grid || "无格") +
    "　<b>谜法（主+辅）：</b>" + esc(methods.join(" + ") || "未给出") + "</p>" +
    (steps.length ? "<table><tr><th>谜面分段</th><th>操作</th><th>逐字解析</th><th>中间结果</th></tr>" +
      steps.map(function (st) {
        return "<tr><td>" + esc(st.segment || "") + "</td><td>" + esc(st.operation || "") +
          "</td><td>" + esc(st.detail || "") + "</td><td>" + esc(st.result || "") + "</td></tr>";
      }).join("") + "</table>" : "<p><b>逐字解析：</b>" + esc(r.explain || "未给出") + "</p>") +
    "<p><b>组合过程（重组验证）：</b>" + esc(normReassembly(r) || r.reassembly || "未给出") + "</p>" +
    "<p><b>谜目验证：</b>" + esc(r.check || "未给出") + "</p>" +
    ((r.notes || r.doubt) ? "<p><b>说明/存疑：</b>" + esc(r.notes || r.doubt) + "</p>" : "") + "</div>";
}
/* 历史记录是否待反思：智能作答且尚未补正解反思 */
function thinkIsPending(rec) {
  return rec && rec.kind === "智能作答" && !rec.reflectedAt;
}
function thinkMarkReflected(id, patch) {
  var list = thinkLoad();
  list.forEach(function (r) {
    if (r.id === id) { r.reflectedAt = new Date().toISOString(); Object.assign(r, patch || {}); }
  });
  thinkSaveList(list);
}
/* 已反思的智能作答记录（v2.10.1 并入）：只标记、绝不自动删除，
   删不删由用户自己决定——单条删除按钮或「清理已反思」批量按钮（点击确认才删）。
   二次反思记录本身不算已反思原记录，清理时保留。 */
function thinkIsReflected(rec) {
  return !!(rec && rec.kind === "智能作答" && rec.reflectedAt);
}
function thinkCleanReflected() {
  var list = thinkLoad();
  var kept = list.filter(function (r) { return !thinkIsReflected(r); });
  thinkSaveList(kept);
  return list.length - kept.length;
}
/* 从历史记录的最终答案里取 AI 当时的谜底 */
function thinkWrongAnswer(rec) {
  var raw = String((rec && rec.answer) || "");
  try { var j = JSON.parse(raw); if (j && j.answer) return String(j.answer); } catch (e) {}
  var m = raw.match(/"answer"\s*:\s*"([^"]+)"/);
  return m ? m[1] : "";
}
/* 思考记录的答案信息：模型答了什么、正解是什么、对错如何（列表醒目展示+详情置顶用）。
   正解来源：记录自身 correctAnswer（已反思/反思记录新版直存）→ 经验库反思规律按谜面回查（旧记录）。 */
function thinkParseAnswer(rec) {
  var raw = String((rec && rec.answer) || "");
  try { var j = JSON.parse(raw); if (j && typeof j === "object") return j; } catch (e) {}
  var a = thinkWrongAnswer(rec);
  return a ? { answer: a } : {};
}
function thinkAnswerInfo(rec) {
  var parsed = thinkParseAnswer(rec);
  var refl = null;
  if (rec && rec.face) {
    var list = reflectLoad();
    for (var i = 0; i < list.length; i++) {
      if (norm(list[i].face) === norm(rec.face) &&
          (!rec.cat || !list[i].cat || norm(list[i].cat) === norm(rec.cat))) { refl = list[i]; break; }
    }
  }
  var isReflect = rec.kind === "二次反思";
  var modelAns = isReflect
    ? (rec.wrongAnswer || (refl && refl.wrongAnswer) || "")
    : (parsed.answer || thinkWrongAnswer(rec) || "");
  var correctAns = rec.correctAnswer || (refl && refl.correctAnswer) || "";
  var verdict = rec.error ? "failed"
    : (correctAns && modelAns ? (norm(modelAns) === norm(correctAns) ? "right" : "wrong")
    : (thinkIsPending(rec) ? "pending" : "unknown"));
  return { parsed: parsed, refl: refl, isReflect: isReflect, modelAns: String(modelAns || ""),
    correctAns: String(correctAns || ""), verdict: verdict,
    correctExplain: rec.correctExplain || (refl && (refl.explain || refl.derivedExplain)) || "",
    doubt: rec.doubt || (refl && refl.doubt) || "" };
}
/* 列表每条的醒目答案行：不用展开就知道它答了什么、对不对、要不要反思 */
function thinkAnswerLineHtml(rec) {
  var info = thinkAnswerInfo(rec);
  var big = function (t) { return '<b class="thinkAnsBig">' + esc(t) + "</b>"; };
  var inner;
  if (info.verdict === "failed") {
    inner = '<span class="thinkVerdict bad">✗ 调用失败</span> 没有答案';
  } else if (info.isReflect) {
    inner = "正解：" + (info.correctAns ? big(info.correctAns) : "（未记录）") +
      (info.modelAns ? ' <span class="meta">它原答「' + esc(info.modelAns) + "」</span>" +
        (info.verdict === "wrong" ? ' <span class="thinkVerdict bad">✗ 答错已反思</span>'
          : info.verdict === "right" ? ' <span class="thinkVerdict ok">✓ 原答正确</span>' : "") : "");
  } else if (rec.kind === "AI出谜") {
    inner = "它出的谜底：" + (info.modelAns ? big(info.modelAns) : "（未解析出）");
  } else if (info.verdict === "right") {
    inner = "它答：" + big(info.modelAns) + ' <span class="thinkVerdict ok">✓ 答对</span>';
  } else if (info.verdict === "wrong") {
    inner = "它答：" + big(info.modelAns) + ' <span class="thinkVerdict bad">✗ 答错</span>' +
      " → 正解：" + big(info.correctAns) +
      (thinkIsPending(rec) ? ' <span class="tag hot thinkPendingTag" data-id="' + rec.id + '">待反思</span>' : "");
  } else if (info.verdict === "pending") {
    inner = "它答：" + (info.modelAns ? big(info.modelAns) : "（未解析出谜底）") +
      ' <span class="tag hot thinkPendingTag" data-id="' + rec.id + '">待反思</span>' +
      ' <span class="meta">核对对错后，答错展开补正解反思</span>';
  } else {
    inner = "它答：" + (info.modelAns ? big(info.modelAns) : "（未解析出谜底）") +
      (info.correctAns ? " · 正解：" + big(info.correctAns) : "");
  }
  return '<span class="thinkAnsLine" data-id="' + rec.id + '">' + inner + "</span>";
}
/* 展开详情置顶：答案+解析在前，思考过程在后 */
function thinkAnswerDetailHtml(rec) {
  var info = thinkAnswerInfo(rec), r = info.parsed;
  var steps = normSteps(r).filter(function (st) {
    return ((String(st.detail || "").match(/[?？]/g) || []).length < 3);
  });
  var methods = Array.isArray(r.methods) ? r.methods.join(" + ") : (r.methods || "");
  var html = '<div class="riddlebox thinkAnsBox">';
  if (info.isReflect) {
    html += '<div class="cat">二次反思 · 正解</div><div class="face">' +
      esc(info.correctAns || "（未记录正解）") + "</div>" +
      (info.modelAns ? "<p>它原答：<b>" + esc(info.modelAns) + "</b>" +
        (info.verdict === "wrong" ? ' <span class="thinkVerdict bad">✗ 答错</span>'
          : info.verdict === "right" ? ' <span class="thinkVerdict ok">✓ 答对</span>' : "") + "</p>" : "") +
      (info.correctExplain ? "<p><b>正解解析：</b>" + esc(info.correctExplain) + "</p>" : "") +
      (r.errorPoint ? "<p><b>错在哪一步：</b>" + esc(r.errorPoint) + "</p>" : "") +
      (r.missedClue ? "<p><b>漏了什么线索：</b>" + esc(r.missedClue) + "</p>" : "") +
      (r.keyInsight ? "<p><b>正确解法关键：</b>" + esc(r.keyInsight) + "</p>" : "") +
      (r.derivedExplain ? "<p><b>按正解反推解析：</b>" + esc(r.derivedExplain) + "</p>" : "") +
      (r.rule ? "<p><b>可复用规律：</b>" + esc(r.rule) + "</p>" : "") +
      (r.strategy ? "<p><b>下次策略：</b>" + esc(r.strategy) + "</p>" : "");
  } else if (rec.error) {
    html += '<div class="cat">调用失败</div><p>' + esc(rec.error) + "</p>";
  } else {
    html += '<div class="cat">' + (rec.kind === "AI出谜" ? "它出的谜" : rec.kind === "追问修正" ? "追问修正版" : "它的答案") +
      (info.verdict === "right" ? ' · <span class="thinkVerdict ok">✓ 答对</span>'
        : info.verdict === "wrong" ? ' · <span class="thinkVerdict bad">✗ 答错</span>'
        : info.verdict === "pending" ? " · 待核对/待反思" : "") + "</div>" +
      '<div class="face">' + (rec.kind === "AI出谜" ? "谜底：" : "它答：") +
      esc(info.modelAns || "（未解析出谜底，看下方原文）") + "</div>" +
      (info.correctAns && info.verdict === "wrong"
        ? "<p>正确答案：<b class=\"thinkAnsBig\">" + esc(info.correctAns) + "</b></p>" : "") +
      (info.correctExplain ? "<p><b>正解解析：</b>" + esc(info.correctExplain) + "</p>" : "") +
      (methods ? "<p><b>方法：</b>" + esc(methods) + "</p>" : "") +
      (steps.length ? "<p><b>逐段扣合：</b></p><table><tr><th>谜面分段</th><th>操作</th><th>说明</th><th>中间结果</th></tr>" +
        steps.map(function (st) {
          return "<tr><td>" + esc(st.segment || "") + "</td><td>" + esc(st.operation || "") +
            "</td><td>" + esc(st.detail || "") + "</td><td>" + esc(st.result || "") + "</td></tr>";
        }).join("") + "</table>"
        : (r.explain ? "<p><b>解析：</b>" + esc(r.explain) + "</p>" : "")) +
      (normReassembly(r) ? "<p><b>重组验证：</b>" + esc(normReassembly(r)) + "</p>" : "") +
      (r.check ? "<p><b>校验：</b>" + esc(r.check) + "</p>" : "") +
      ((r.notes || r.doubt) ? "<p><b>存疑/备注：</b>" + esc(r.notes || r.doubt) + "</p>" : "");
  }
  if (info.doubt && !info.isReflect) html += "<p><b>反思疑点：</b>" + esc(info.doubt) + "</p>";
  return html + "</div>";
}
/* 回放自评：拿经验库自身当考题，看方法推荐 top1/top3 命中率（留一法，防止自证） */
function replayAccuracy(model, extra, opts) {
  model = model || learnModel();
  opts = opts || {};
  var n = 0, top1 = 0, top1Primary = 0, top3 = 0, fails = [];
  /* 默认拿经验库自身做留一法回放；传 opts.items 可换成留出的测试集（模型只含训练条目） */
  var list = (opts.items || model.items).map(function (it) {
    return {
      face: String(it.face || it.clue || ""),
      cat: String(it.cat || it.category || ""),
      methods: it.methods || [],
      tokens: it.tokens || learnTokens(norm(it.face || it.clue || ""))
    };
  });
  list.forEach(function (it) {
    if (!it.methods.length) return;
    n++;
    var corr = corrHits(it.face, extra), sig = signalHits(it.face, it.cat, extra);
    var tokMap = {};
    it.tokens.forEach(function (x) { tokMap[x] = 1; });
    var exclude = opts.holdout ? null
      : { tokens: tokMap, methods: it.methods, cat: norm(it.cat) };
    var recs = recommendMethods(it.face, it.cat, extra, corr, sig, exclude, model);
    var ids = recs.map(function (r) { return r.id; });
    if (it.methods.indexOf(ids[0]) >= 0) top1++;
    if (ids[0] === it.methods[0]) top1Primary++;
    var inTop3 = it.methods.some(function (m) { return ids.slice(0, 3).indexOf(m) >= 0; });
    if (inTop3) top3++;
    else if (fails.length < 5) fails.push({ face: it.face, expect: it.methods.map(methodName).join("、"),
      got: ids.slice(0, 3).map(methodName).join("、") || "无推荐" });
  });
  var pct = function (x) { return n ? Math.round(x * 100 / n) : 0; };
  return { n: n, top1: pct(top1), top1Primary: pct(top1Primary), top3: pct(top3), fails: fails };
}
/* 解析文本拼给提示词用 */
function analysisText(r) {
  var steps = Array.isArray(r.steps) ? r.steps : [];
  if (steps.length) return steps.map(function (st) {
    return [st.segment, st.operation, st.result].filter(function (x) { return x; }).join("→");
  }).join("；");
  return r.explain || "";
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
/* 线索词命中 → 候选方法推荐（含理由）。返回 [{id,score,reasons[]}] 降序
   exclude：回放自评时排除该条自身对经验规律的贡献（留一法） */
function recommendMethods(face, cat, extra, corr, signals, exclude, model, userHint) {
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
/* 学习加权：经验库的线索规律（谜面词 → 方法共现）与谜目先验 */
var lm = model || learnModel();
if (lm && lm.enabled && lm.items.length) {
  var hint = learnHint(face, cat, lm, exclude);
  Object.keys(hint.boost).forEach(function (m) { add(m, hint.boost[m], hint.why[m][0]); });
}
/* 题目自带提示（如离合/会意法/粉底格）：命中方法名/大类名强加权，本地检索也按提示排 */
if (userHint) {
  var uh = String(userHint);
  D.units.forEach(function (u) {
    var nm = u.title.replace(/^\d+\./, "");
    if (nm.length >= 2 && uh.indexOf(nm.replace(/法$/, "")) >= 0) add(u.id, 12, "题目提示「" + uh + "」指定此法");
  });
  (D.classes || []).forEach(function (c) {
    if (uh.indexOf(c.name.replace(/（.*$/, "").replace(/类$/, "").split("/")[0]) >= 0)
      c.methods.forEach(function (id) { add(id, 6, "题目提示「" + uh + "」属" + c.name); });
  });
}
var huiyiHint = /会意/.test(face) || /会意/.test(cat || "") || /会意/.test(userHint || "");
return Object.keys(out).map(function (k) {
  var r = out[k], cls = methodClass[r.id];
  if (!huiyiHint && cls && cls.id === "tax-huiyi") {
    r.score = Math.round(r.score * 5) / 10;
    r.reasons.push("题目未提示会意，会意放最后（u46）");
  }
  return r;
}).sort(function (a, b) { return b.score - a.score;}).slice(0, 6);
}

/* 解析部件库（v2.6.5）：记解析部件而非整题。触发词/字命中→可套用部件，
   遇含相同字的新题直接套部件再组合；部件只是积木，须与全题扣合复核。 */
function partsFor(face, limit) {
  var f = norm(face); if (!f || !D.parts) return [];
  var scored = [];
  D.parts.forEach(function (p) {
    var best = 0, hit = "";
    p.triggers.forEach(function (t) {
      var sc = 0;
      if (f.indexOf(t) >= 0) sc = t.length >= 3 ? t.length * 3 : (t.length === 2 ? 5 : 1.6);
      else if (t.length >= 2 && t.length <= 3 && f.indexOf(t[0]) >= 0 && /[后下前上中边头尾首末里外]/.test(t) &&
               /[后下前上中边头尾首末里外]/.test(f)) sc = 2.2; /* 同字+方位词异位命中 */
      if (sc > best) { best = sc; hit = t; }
    });
    if (best > 0) scored.push({ p: p, score: best, hit: hit });
  });
  scored.sort(function (a, b) { return b.score - a.score; });
  var seen = {}, out = [];
  scored.forEach(function (x) {
    var k = x.hit + "|" + x.p.part;
    if (seen[k] || out.length >= (limit || 14)) return;
    seen[k] = 1; out.push(x);
  });
  return out;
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
  /* 经验库/我的题库：学过的题与解析优先参与检索，原题命中直接给谜底与解析 */
  var lm = learnModel();
  if (lm && lm.enabled) lm.items.forEach(function (it) {
    var sc = scoreFace(f, fSet, fBi, norm(it.face));
    if (sc.score < 14) return;
    /* 同面同底已由站内例谜/大题库给出时不再重复列（解析已在该行） */
    var dup = out.some(function (x) {
      return norm(x.face) === norm(it.face) && norm(x.answer) === norm(it.answer);
    });
    if (dup) return;
    if (cat && it.cat === cat) { sc.score += 10; sc.why.push("同谜目"); }
    out.push({ face: it.face, cat: it.cat, answer: it.answer, methods: it.methods,
      explain: it.explain, learned: true, origin: it.origin,
      source: (it.origin === "mine" ? "我的题库" : "经验库") + " · 已学解析",
      kind: "经验", score: Math.round(sc.score * 10) / 10, why: sc.why });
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
function solveFormHtml(faceId, catId, face, cat, hintId, hint) {
return '<div class="solve-field"><label for="' + faceId + '">谜面</label>' +
'<p class="field-help">谜面是题目本身，就是要猜的那句话。例如：记者前去，提到约见</p>' +
'<input type="search" id="' + faceId + '" value="' + esc(face || "") +
'" placeholder="在这里输入谜面" autocomplete="off" aria-label="谜面"></div>' +
'<div class="solve-field"><label for="' + catId + '">谜目</label>' +
'<p class="field-help">谜目是答案的范围和格式，告诉你猜什么。例如：打一人物、15笔字、打一字。题目没给谜目时可以留空。</p>' +
'<input type="text" id="' + catId + '" value="' + esc(cat || "") +
'" placeholder="在这里输入谜目（可留空）" autocomplete="off" aria-label="谜目"></div>' +
(hintId ? '<div class="solve-field"><label for="' + hintId + '">提示（可选）</label>' +
'<p class="field-help">题目自带的提示或指定谜法填这里，AI 会优先按提示解。例如：离合、会意法、粉底格。没有提示就留空。</p>' +
'<input type="text" id="' + hintId + '" value="' + esc(hint || "") +
'" placeholder="如：离合、会意法、粉底格（可留空）" autocomplete="off" aria-label="提示"></div>' : "") +
ocrBlockHtml(faceId) +
'<div class="solve-submit"><button class="btn" type="submit">让 AI 回答谜底</button> ' +
'<button class="btn ghost" type="button" data-clear-draft>清空</button></div>' +
'<div class="meta" id="' + faceId + '-paste-note" aria-live="polite">也可以把整段粘贴到谜面框（如“谜面：… 谜目：打一字 提示：离合”或“…（打一成语）”），系统会自动拆到各栏，拆完请核对。</div>';
}

/* 输入草稿：谜面/谜目/提示自动存 localStorage，切模型/切页/刷新回来不丢（v2.7.3） */
function loadDraft() { var d = store("dengmi_draft"); return d && typeof d === "object" ? d : {}; }
function saveDraft(face, cat, hint) { store("dengmi_draft", { face: face || "", cat: cat || "", hint: hint || "" }); }
function bindDraft(faceId, catId, hintId) {
  var f = document.getElementById(faceId), c = document.getElementById(catId), h = hintId ? document.getElementById(hintId) : null;
  if (!f || !c) return;
  function save() { saveDraft(f.value, c.value, h ? h.value : ""); }
  [f, c, h].forEach(function (el) { if (el) { el.addEventListener("input", function () { save(); var out = document.getElementById("solveOut"); if (out && out.innerHTML) out.innerHTML = '<div class="notice">题目已修改，上一题结果已清除，点「让 AI 回答谜底」重新作答。</div>'; }); el.addEventListener("change", save); } });
  f.addEventListener("paste", function () { setTimeout(save, 50); }); /* 粘贴自动拆谜目后也存 */
  var clr = document.querySelector("[data-clear-draft]");
  if (clr) clr.onclick = function () {
    f.value = ""; c.value = ""; if (h) h.value = ""; saveDraft("", "", "");
    var drop = document.getElementById(faceId + "-ocr-drop");
    if (drop && drop._clearOcr) drop._clearOcr(); /* 清空一并移除图片/取消识别（v2.10.1） */
    var note = document.getElementById(faceId + "-paste-note");
    if (note) note.textContent = "也可以把整段粘贴到谜面框（如“谜面：… 谜目：打一字 提示：离合”或“…（打一成语）”），系统会自动拆到各栏，拆完请核对。";
    var out2 = document.getElementById("solveOut"); if (out2) out2.innerHTML = "";
    f.focus();
  };
}
/* 粘贴整段题目时自动识别谜面/谜目/提示并填入各栏（v2.9.4）。
   只认明确信号：带冒号的标签（谜面：/谜目：/提示：/谜法：/谜格：）、
   括号里的谜目或提示（（打一成语）（提示：离合））、句尾明确的谜目短语
   （… 打一字，13画 / … 15笔字）。识别不到就不拆、按普通粘贴处理，不乱猜。 */
function parsePasteRiddle(text) {
  var raw = cleanMd(String(text || "")).trim().replace(/^\d+\s*[.、)]\s*/, "");
  if (!raw || raw.length > 600) return null;
  /* （提示：离合）这类括号内标签先展开成分段，避免切碎括号谜目 */
  raw = raw.replace(/[（(【\[]\s*(提示|谜法|谜格|谜目|类别)\s*[：:]\s*([^）)】\]]+)[）)】\]]/g, "；$1：$2；");
  /* 多行粘贴时，单独成行的谜目/提示（如一行「打一字」、一行「离合」）也认 */
  if (raw.indexOf("\n") >= 0) raw = raw.split(/\n+/).map(function (ln) {
    var t = ln.trim();
    if (/^(打[一二三四五六七八九十\d]+[^\s，,；;。]{1,12}|\d+\s*[笔画]字)([，,、]\s*\d+\s*[笔画])?$/.test(t)) return "谜目：" + t;
    if (/^(离合|会意法?|谐音|借代|象形|[^\s，,；;。]{1,8}格)$/.test(t)) return "提示：" + t;
    return ln;
  }).join("\n");
  var face = "", cat = "", hint = "", found = [];
  function cleanSeg(s) {
    s = String(s || "").replace(/\s*\n\s*/g, "").trim()
      .replace(/^[；;，,、\s]+/, "").replace(/[；;，,、。\s]+$/, "").trim();
    /* 只清掉不配对的残括号（如标签在括号内被切开留下的「（」「）」） */
    var opens = (s.match(/[（(【\[]/g) || []).length, closes = (s.match(/[）)】\]]/g) || []).length;
    if (opens > closes) s = s.replace(/[（(【\[\s]+$/, "");
    if (closes > opens) s = s.replace(/^[（(【\[]+/, "").replace(/[）)】\]\s]+$/, "");
    return s.trim();
  }
  function isCatText(s) {
    s = String(s || "").replace(/\s/g, "");
    if (!s || s.length > 24 || /[。；;]/.test(s)) return false;
    return /^(打[一二三四五六七八九十\d]+.+|\d+[笔画]字?|[一二三四五六七八九十]+笔字|(少|多)笔(画)?字|字|词语|成语|人名|地名|书名|物名)$/.test(s) ||
      /* 「2字数学家」「二字食品」「三字家禽」「二字浙江地名」等字数+类别 */
      /^[一二三四五六七八九十\d]+字.{1,16}$/.test(s) ||
      /* 类别词结尾：职业/人名/品牌/中药/节气/诗词等 */
      /(字|词语|成语|俗语|人名|地名|书名|物名|品牌|名词|用语|人物|家禽|食品|菜肴|动物|植物|花卉|歌曲|影视|中药|药材|节气|节日|诗词|唐诗|别称|酒名|篇目|行为|国手|演员|职业|数学家|科学家|文学家|艺术家|政治家|军事家|发明家|教育家|思想家|书法家|画家|作家|诗人|歌手|运动员|教练|教师|医生|护士|警察|军人|工人|农民|商人|名称|称谓|简称|全称)$/.test(s) ||
      /(节气|节日|品牌|中药|成语|俗语|人名|地名|职业)/.test(s);
  }
  function extractBrackets(s) {
    s = String(s || "");
    return s.replace(/[（(【\[]([^）)】\]]{1,40})[）)】\]]/g, function (all, inner, offset) {
      inner = inner.trim();
      var hm = inner.match(/^(?:提示|谜法|谜格|方法)\s*[：:]?\s*(.+)$/);
      if (hm && !hint) { hint = cleanSeg(hm[1]); found.push("提示"); return " "; }
      if (isCatText(inner) && !cat) { cat = inner; found.push("谜目"); return " "; }
      /* 句尾括号短语多半是谜目（如（节气一）（演员）（日常行为）（美酒别称））：
         括号在句尾、内文简短且非方位/方法词时拆为谜目，覆盖旧谜目 */
      var rest = s.slice(offset + all.length).replace(/[\s。．.；;，,、]/g, "");
      var before = s.slice(0, offset).replace(/[\s。．.；;，,、]/g, "");
      if (!cat && !rest && before.length >= 2 && inner.length >= 2 && inner.length <= 20 &&
          !/[。；;，,]/.test(inner) &&
          !/^(上|下|左|右|前|后|里|外|中|头|尾|首|末|左边|右边|上边|下边|前面|后面|里面|外面|谜底|答案|解析|注|说明)$/.test(inner) &&
          !/^(离合|会意|谐音|借代|象形|指事|形声|增损|减损|方位取字|拆字|拼字|.{1,6}法|.{1,6}格)$/.test(inner)) {
        cat = inner; found.push("谜目"); return " ";
      }
      if (!hint && inner.length <= 10 &&
          /^(离合|会意|谐音|借代|象形|指事|形声|增损|减损|方位取字|拆字|拼字|.{1,6}法|.{1,6}格)$/.test(inner)) {
        hint = inner; found.push("提示"); return " ";
      }
      return all;
    });
  }
  /* 1) 带冒号的标签分段（同行或多行都行，顺序不限） */
  var labelRe = /(谜面|题目|谜目|类别|提示|谜法|谜格|方法|谜底|答案|解析|说明)\s*[：:]\s*/g;
  var labels = [], m;
  while ((m = labelRe.exec(raw))) labels.push({ name: m[1], start: m.index, end: labelRe.lastIndex });
  if (labels.length) {
    var pre = cleanSeg(raw.slice(0, labels[0].start));
    labels.forEach(function (lb, i) {
      var seg = cleanSeg(raw.slice(lb.end, i + 1 < labels.length ? labels[i + 1].start : raw.length));
      if (!seg) return;
      if ((lb.name === "谜面" || lb.name === "题目") && !face) { face = seg; found.push("谜面"); }
      else if ((lb.name === "谜目" || lb.name === "类别") && !cat) { cat = seg; found.push("谜目"); }
      else if (lb.name === "提示" || lb.name === "谜法" || lb.name === "谜格" || lb.name === "方法") {
        hint = hint ? hint + "；" + seg : seg; found.push("提示");
      }
      /* 谜底/答案/解析/说明段落忽略，不填进题目栏 */
    });
    if (!face && pre && pre.length <= 120) face = pre;
  } else {
    face = cleanSeg(raw);
  }
  if (!face) return null;
  /* 2) 谜面/谜目段里再拆括号谜目、括号提示 */
  face = cleanSeg(extractBrackets(face));
  if (cat) cat = cleanSeg(extractBrackets(cat));
  /* 3) 无冒号的明确写法：句尾「谜目打一字」「提示离合」 */
  if (!hint) {
    var hm2 = face.match(/(?:^|[\s，,；;、])提示\s*(离合|会意法?|谐音|借代|象形|[^\s，,；;。]{1,8}格)(?=$|[\s，,；;、。])/);
    if (hm2) { hint = hm2[1]; face = cleanSeg(face.slice(0, hm2.index) + face.slice(hm2.index + hm2[0].length)); found.push("提示"); }
  }
  if (!cat) {
    var cm = face.match(/(?:^|[\s，,；;、])谜目\s*(打[^\s，,；;。]{1,14}|\d+\s*[笔画]字)(?=$|[\s，,；;、。])/);
    if (cm) { cat = cm[1]; face = cleanSeg(face.slice(0, cm.index) + face.slice(cm.index + cm[0].length)); found.push("谜目"); }
  }
  /* 4) 句尾明确谜目短语：… 打一字，13画 / … 15笔字 */
  if (!cat) {
    var tm = face.match(/(?:^|[\s，,；;、])((?:打[一二三四五六七八九十\d]+[^\s，,；;。]{1,12}|\d+\s*[笔画]字|(?:少|多)笔(?:画)?字|[一二三四五六七八九十\d]+字[^\s，,；;。]{1,12})(?:[，,、]\s*\d+\s*[笔画])?)\s*[。]?\s*$/);
    if (tm && tm.index > 0) { cat = tm[1]; face = cleanSeg(face.slice(0, tm.index)); found.push("谜目"); }
  }
  face = face.replace(/^[「『“"《]+|[」』”"》]+$/g, "").replace(/[，,、]$/, "").trim();
  /* 谜目归一：去空格、「13画」→「13笔」以便笔画校验能识别 */
  cat = cleanSeg(cat).replace(/\s/g, "").replace(/(\d+)画/g, "$1笔");
  hint = cleanSeg(hint);
  if (!face || face.length > 120 || cat.length > 30 || hint.length > 60) return null;
  if (!cat && !hint && found.indexOf("谜面") < 0) return null; /* 无明确信号不拆 */
  return { face: face, cat: cat, hint: hint, found: found };
}
/* 谜面/谜目/提示任一框粘贴整段题目，自动拆分填入各栏并存草稿 */
function bindPasteSplit(faceId, catId, hintId) {
  var faceEl = document.getElementById(faceId), catEl = document.getElementById(catId);
  var hintEl = hintId ? document.getElementById(hintId) : null;
  var noteEl = document.getElementById(faceId + "-paste-note");
  if (!faceEl || !catEl) return;
  [faceEl, catEl, hintEl].forEach(function (el) {
    if (!el) return;
    el.addEventListener("paste", function (e) {
      var text = "";
      if (e.clipboardData) text = e.clipboardData.getData("text");
      else if (window.clipboardData) text = window.clipboardData.getData("Text");
      var p = parsePasteRiddle(text);
      if (!p) return; /* 识别不准：不拦截，普通粘贴 */
      e.preventDefault();
      faceEl.value = p.face; if (p.cat) catEl.value = p.cat;
      if (hintEl && p.hint) hintEl.value = p.hint;
      saveDraft(faceEl.value, catEl.value, hintEl ? hintEl.value : "");
      if (noteEl) noteEl.textContent = "已自动拆分填入：谜面「" + p.face + "」" +
        (catEl.value ? " · 谜目「" + catEl.value + "」" : " · 谜目（空）") +
        (hintEl && hintEl.value ? " · 提示「" + hintEl.value + "」" : "") + "，请核对无误再作答。";
    });
  });
  /* v2.10.2 手动输入/编辑谜面也拆分（不只粘贴）：停顿600ms或失焦时识别括号谜目/提示；
     只覆盖识别到的栏位，删谜面不连带删谜目/提示 */
  var _mt = null;
  function manualSplit() {
    var v = faceEl.value.trim(); if (!v) return;
    var p = parsePasteRiddle(v);
    if (!p || (!p.cat && !p.hint) || p.face === v) return;
    faceEl.value = p.face;
    if (p.cat) catEl.value = p.cat;
    if (hintEl && p.hint) hintEl.value = p.hint;
    saveDraft(faceEl.value, catEl.value, hintEl ? hintEl.value : "");
    if (noteEl) noteEl.textContent = "已自动拆分填入：谜面「" + p.face + "」" +
      (catEl.value ? " · 谜目「" + catEl.value + "」" : "") +
      (hintEl && hintEl.value ? " · 提示「" + hintEl.value + "」" : "") + "，请核对无误再作答。";
  }
  faceEl.addEventListener("input", function () { clearTimeout(_mt); _mt = setTimeout(manualSplit, 600); });
  faceEl.addEventListener("blur", manualSplit);
}


/* ================= 图片识别（v2.9.6）：拖拽/粘贴/上传，像聊天框一样放图 =================
   路线：已配置视觉模型（BYOK 多模态，图片发给所选厂商）优先；
   否则浏览器端 Tesseract.js 中文 OCR 兜底（图片不上传，首次需联网加载识别包）。 */
/* v2.10.1 移除图片：预览图带「✕ 移除图片」，识别进行中也可点——
   用序号作废本次识别，迟到的结果/进度不再填栏、不再改状态（底层 OCR/模型调用不强杀，只忽略结果）。 */
function clearOcrPreview(preview) {
  if (!preview) return;
  var img = preview.querySelector("img");
  if (img) { if (img._url) { URL.revokeObjectURL(img._url); img._url = null; } img.removeAttribute("src"); }
  preview.hidden = true;
}
function clearAllOcrIn(root) {
  if (!root || !root.querySelectorAll) return;
  root.querySelectorAll("[data-ocr-clearable]").forEach(function (z) { if (z._clearOcr) z._clearOcr(); });
}
function ocrBlockHtml(faceId) {
  var id = faceId + "-ocr";
  return '<div class="ocr-drop" id="' + id + '-drop" data-ocr-clearable tabindex="0" aria-label="图片识别区">' +
    '<button class="btn ghost" type="button" id="' + id + '-btn">📷 识别图片</button> ' +
    '<span class="meta">把题目图片拖进来，或粘贴截图（Ctrl+V），也可以点按钮拍照/上传；识别后自动填谜面/谜目/提示。</span>' +
    '<input type="file" id="' + id + '-file" accept="image/*" hidden>' +
    '<div class="ocr-preview" id="' + id + '-preview" hidden><img alt="待识别图片预览">' +
    '<button class="btn ghost small ocr-remove" type="button" id="' + id + '-remove">✕ 移除图片</button></div>' +
    '<div class="meta" id="' + id + '-status" aria-live="polite"></div>' +
    '<details id="' + id + '-rawbox" hidden><summary>识别原文（可核对修改）</summary>' +
    '<textarea id="' + id + '-raw" rows="4" style="width:100%"></textarea>' +
    '<button class="btn plain small" type="button" id="' + id + '-apply">按修改后的原文重新填栏</button></details>' +
    '<div class="meta">隐私：当前模型支持看图时，图片会发给你选的模型厂商识别；不支持时在本机浏览器 OCR，不上传服务器。</div></div>';
}
function isVisionModel(cfg) {
  if (!cfg || !cfg.key || !cfg.model) return false;
  return /gemini|gpt-4o|gpt-4\.1|gpt-5|claude|qwen[^ ]*vl|qvq|glm-4[^ ]*v|vision|pixtral|llama[^ ]*vision|internvl|minicpm-v|step-1v|doubao[^ ]*vision|ernie[^ ]*vl|moonshot-v1-[^ ]*vision|kimi[^ ]*vision/i.test(cfg.model);
}
var _tessLoading = null;
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (_tessLoading) return _tessLoading;
  _tessLoading = new Promise(function (resolve, reject) {
    var sc = document.createElement("script");
    sc.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
    sc.onload = function () { window.Tesseract ? resolve(window.Tesseract) : reject(new Error("OCR 组件加载失败")); };
    sc.onerror = function () { _tessLoading = null; reject(new Error("OCR 组件加载失败（需联网），请检查网络后重试")); };
    document.head.appendChild(sc);
  });
  return _tessLoading;
}
function imageToDataUrl(file) {
  return new Promise(function (resolve, reject) {
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () {
      try {
        var max = 1800, scale = Math.min(1, max / Math.max(img.width, img.height));
        var cv = document.createElement("canvas");
        cv.width = Math.max(1, Math.round(img.width * scale));
        cv.height = Math.max(1, Math.round(img.height * scale));
        cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        resolve(cv.toDataURL("image/jpeg", 0.88));
      } catch (e) { URL.revokeObjectURL(url); reject(e); }
    };
    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("图片读取失败，换一张试试")); };
    img.src = url;
  });
}
function recognizeImage(file, onStatus) {
  if (!file || !/^image\//.test(file.type || "")) return Promise.reject(new Error("这不是图片文件"));
  if (file.size > 15 * 1024 * 1024) return Promise.reject(new Error("图片太大了（超过 15MB），请压缩或截图后再试"));
  onStatus("正在读取图片…");
  return imageToDataUrl(file).then(function (dataUrl) {
    var cfg = (typeof llmCfg === "function") ? llmCfg() : null;
    function viaOcr(note) {
      onStatus((note ? note + "；" : "") + "正在本机 OCR 识别（首次要加载中文识别包，稍等）…");
      return loadTesseract().then(function (T) {
        return T.recognize(dataUrl, "chi_sim+eng", { logger: function (m) {
          if (m && m.status === "recognizing text")
            onStatus("正在本机 OCR 识别… " + Math.round((m.progress || 0) * 100) + "%");
        }});
      }).then(function (r) {
        return { text: String((r && r.data && r.data.text) || "").trim(), via: "本机 OCR" };
      });
    }
    if (isVisionModel(cfg)) {
      onStatus("正在用你的视觉模型（" + cfg.model + "）识别图片…");
      var vcfg = Object.assign({}, cfg, { _thinkCtx: { kind: "图片识别", face: "（图片）", cat: "", hint: "" } });
      return callLLM(vcfg, [{ role: "user", content: [
        { type: "text", text: "请逐字转录图片中的全部文字，保留原有分行和标签（如谜面/谜目/提示/谜底/解析）。只输出转录文字，不要解释、不要解谜、不要补充图片里没有的内容。" },
        { type: "image_url", image_url: { url: dataUrl } }
      ]}], 1200).then(function (txt) {
        var t = String(txt || "").replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, "").trim();
        if (!t) throw new Error("视觉模型未返回文字");
        return { text: t, via: "视觉模型 " + cfg.model };
      }).catch(function (err) {
        return viaOcr("视觉模型识别失败（" + String((err && err.message) || err).slice(0, 80) + "），改用本机 OCR");
      });
    }
    return viaOcr(cfg && cfg.key ? "当前模型不支持看图" : "尚未配置视觉模型");
  });
}
function applyOcrText(text, faceEl, catEl, hintEl, noteEl) {
  var raw = String(text || "").trim();
  var p = parsePasteRiddle(raw);
  if (p) {
    faceEl.value = p.face; if (p.cat) catEl.value = p.cat;
    if (hintEl && p.hint) hintEl.value = p.hint;
    saveDraft(faceEl.value, catEl.value, hintEl ? hintEl.value : "");
    if (noteEl) noteEl.textContent = "已自动拆分填入：谜面「" + p.face + "」" +
      (p.cat ? " · 谜目「" + p.cat + "」" : " · 谜目（空）") +
      (p.hint ? " · 提示「" + p.hint + "」" : "") + "，请核对无误再作答。";
    return true;
  }
  var one = raw.replace(/\s*\n\s*/g, " ").replace(/\s+/g, " ").trim();
  if (one && one.length <= 120) {
    faceEl.value = one; saveDraft(one, catEl.value, hintEl ? hintEl.value : "");
    if (noteEl) noteEl.textContent = "已把识别文字填入谜面，请核对谜目/提示是否需要补填。";
    return true;
  }
  if (noteEl) noteEl.textContent = "识别文字较长或没拆出谜面/谜目，请在下方「识别原文」里核对修改后点重新填栏。";
  return false;
}
function bindImageOcr(faceId, catId, hintId) {
  var faceEl = document.getElementById(faceId), catEl = document.getElementById(catId);
  var hintEl = hintId ? document.getElementById(hintId) : null;
  var id = faceId + "-ocr";
  var drop = document.getElementById(id + "-drop"), btn = document.getElementById(id + "-btn");
  var fileEl = document.getElementById(id + "-file"), status = document.getElementById(id + "-status");
  var preview = document.getElementById(id + "-preview"), rawbox = document.getElementById(id + "-rawbox");
  var rawEl = document.getElementById(id + "-raw"), applyBtn = document.getElementById(id + "-apply");
  var removeBtn = document.getElementById(id + "-remove");
  var noteEl = document.getElementById(faceId + "-paste-note");
  if (!faceEl || !drop || !btn || !fileEl) return;
  var busy = false, dragN = 0, seq = 0;
  function setStatus(t) { if (status) status.textContent = t; }
  function clearImage() {
    seq++; busy = false; btn.disabled = false;
    clearOcrPreview(preview);
    if (rawEl) rawEl.value = "";
    if (rawbox) { rawbox.hidden = true; rawbox.open = false; }
    setStatus(""); fileEl.value = "";
  }
  drop._clearOcr = clearImage;
  if (removeBtn) removeBtn.onclick = clearImage;
  function handle(file) {
    if (!file || busy) return;
    var my = ++seq;
    busy = true; btn.disabled = true;
    if (preview) {
      var img = preview.querySelector("img");
      if (img) { if (img._url) URL.revokeObjectURL(img._url); img._url = URL.createObjectURL(file); img.src = img._url; }
      preview.hidden = false;
    }
    recognizeImage(file, function (t) { if (my === seq) setStatus(t); }).then(function (r) {
      if (my !== seq) return; /* 已移除图片：迟到结果不填栏 */
      if (rawEl) rawEl.value = r.text;
      if (rawbox) rawbox.hidden = false;
      var ok = applyOcrText(r.text, faceEl, catEl, hintEl, noteEl);
      setStatus("识别完成（" + r.via + "）" + (ok ? "，已填入各栏，请核对。" : "，请核对下方原文。"));
    }).catch(function (err) {
      if (my !== seq) return;
      setStatus("识别失败：" + String((err && err.message) || err));
    }).then(function () { if (my === seq) { busy = false; btn.disabled = false; } });
  }
  btn.onclick = function () { fileEl.click(); };
  fileEl.onchange = function () { handle(fileEl.files && fileEl.files[0]); fileEl.value = ""; };
  if (applyBtn) applyBtn.onclick = function () {
    if (applyOcrText(rawEl.value, faceEl, catEl, hintEl, noteEl)) setStatus("已按修改后的原文重新填栏，请核对。");
  };
  ["dragenter", "dragover"].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); dragN++; drop.classList.add("dragover"); });
  });
  ["dragleave", "drop"].forEach(function (ev) {
    drop.addEventListener(ev, function (e) {
      e.preventDefault(); dragN = ev === "drop" ? 0 : Math.max(0, dragN - 1);
      if (!dragN) drop.classList.remove("dragover");
    });
  });
  drop.addEventListener("drop", function (e) {
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) handle(f); else setStatus("拖进来的不是图片文件。");
  });
  /* 整页粘贴截图（像聊天框）：表单还在页面上时才接管图片粘贴，文字粘贴不拦截 */
  document.addEventListener("paste", function (e) {
    if (!document.body.contains(faceEl)) return;
    var items = (e.clipboardData && e.clipboardData.items) || [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].type && items[i].type.indexOf("image/") === 0) {
        e.preventDefault(); handle(items[i].getAsFile()); return;
      }
    }
  });
}

/* 通用迷你图片识别：给任意文字表单加拖拽/粘贴/上传识别。
   applyFn(text) 负责把识别文字填入对应框并返回提示语；targets 为可拖图/粘图的目标框。
   粘贴只在焦点位于本表单内时接管，避免多表单（如思考复盘多条记录）互相抢图。 */
var _ocrMiniSeq = 0;
function ocrMiniHtml(label) {
  var uid = "ocrmini" + (++_ocrMiniSeq);
  return '<div class="ocr-mini" data-ocr-clearable data-ocr-uid="' + uid + '">' +
    '<button class="btn ghost small" type="button" data-ocr-btn>📷 识别图片</button> ' +
    '<span class="meta">' + esc(label || "图片拖到这里或输入框上、点进输入框后粘贴截图（Ctrl+V）、或点按钮上传，识别后自动填栏。") + '</span>' +
    '<input type="file" accept="image/*" hidden data-ocr-file>' +
    '<div class="ocr-preview" hidden data-ocr-preview><img alt="待识别图片预览">' +
    '<button class="btn ghost small ocr-remove" type="button" data-ocr-remove>✕ 移除图片</button></div>' +
    '<div class="meta" data-ocr-status aria-live="polite"></div></div>';
}
function bindOcrMini(container, applyFn, targets) {
  if (!container) return;
  var zone = container.querySelector(".ocr-mini");
  if (!zone) return;
  var btn = zone.querySelector("[data-ocr-btn]"), fileEl = zone.querySelector("[data-ocr-file]");
  var status = zone.querySelector("[data-ocr-status]"), preview = zone.querySelector("[data-ocr-preview]");
  var removeBtn = zone.querySelector("[data-ocr-remove]");
  var busy = false, seq = 0;
  function setStatus(t) { if (status) status.textContent = t; }
  function clearImage() {
    seq++; busy = false; btn.disabled = false;
    clearOcrPreview(preview); setStatus(""); fileEl.value = "";
  }
  zone._clearOcr = clearImage;
  if (removeBtn) removeBtn.onclick = clearImage;
  function handle(file) {
    if (!file || busy) return;
    var my = ++seq;
    busy = true; btn.disabled = true;
    if (preview) {
      var img = preview.querySelector("img");
      if (img) { if (img._url) URL.revokeObjectURL(img._url); img._url = URL.createObjectURL(file); img.src = img._url; }
      preview.hidden = false;
    }
    recognizeImage(file, function (t) { if (my === seq) setStatus(t); }).then(function (r) {
      if (my !== seq) return; /* 已移除图片：迟到结果不填栏 */
      var msg = applyFn(r.text) || "已填入，请核对。";
      setStatus("识别完成（" + r.via + "）：" + msg);
    }).catch(function (err) {
      if (my !== seq) return;
      setStatus("识别失败：" + String((err && err.message) || err));
    }).then(function () { if (my === seq) { busy = false; btn.disabled = false; } });
  }
  btn.onclick = function () { fileEl.click(); };
  fileEl.onchange = function () { handle(fileEl.files && fileEl.files[0]); fileEl.value = ""; };
  var dropEls = [zone].concat(targets || []);
  dropEls.forEach(function (el) {
    if (!el) return;
    el.addEventListener("dragover", function (e) { e.preventDefault(); el.classList.add("dragover"); });
    el.addEventListener("dragleave", function () { el.classList.remove("dragover"); });
    el.addEventListener("drop", function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f && /^image\//.test(f.type || "")) { e.preventDefault(); el.classList.remove("dragover"); handle(f); }
    });
  });
  container.addEventListener("paste", function (e) {
    var items = (e.clipboardData && e.clipboardData.items) || [];
    for (var i = 0; i < items.length; i++) {
      if (items[i].type && items[i].type.indexOf("image/") === 0) {
        e.preventDefault(); handle(items[i].getAsFile()); return;
      }
    }
  });
}
/* 识别文字填「正解+解析」两框：整段带标签自动拆；无标签短文本填正解、长文本填解析 */
function applyOcrCorrect(text, ansEl, noteEl) {
  var raw = String(text || "").trim();
  var parsed = parseEntry(raw);
  if (parsed.answer || parsed.explain) {
    if (parsed.answer) ansEl.value = parsed.answer;
    if (parsed.explain) noteEl.value = parsed.explain;
    return "已自动拆分填入：谜底「" + (parsed.answer || "未识别") + "」· 解析 " +
      (parsed.explain ? parsed.explain.length + " 字" : "未识别") + "，请核对。";
  }
  var one = raw.replace(/\s*\n\s*/g, " ").replace(/\s+/g, " ").trim();
  if (one && one.length <= 16) { ansEl.value = one; return "已填入正确谜底「" + one + "」，请核对。"; }
  if (raw) { noteEl.value = raw; return "未识别出谜底标签，已把识别文字填入解析框，请核对并补正解。"; }
  return "没识别出文字，换一张清晰点的图试试。";
}

/* ================= 首页：搜索优先门面 ================= */
function viewHome() {
setTitle("首页"); navOn("");
var saved = store("dengmi_saved") || [];
app.innerHTML =
"<h1>溪寒灯谜</h1>" +
'<p class="lede">灯谜辅助答题资料站：存放全部猜谜方法（七大类 40 法 + 谜格体系）与大题库' +
"（字谜 2.7 万 + 歇后语 1.4 万 + 汉字库，分片按需加载）。把谜面粘进来，站内先用线索词、对应表与相似例谜检索“已学会的经验”，" +
"并用汉字库离线校验笔画与部件；接入你自己的大模型后，可在此基础上智能作答。" +
"你为谜题补的每条解析都会入库并沉淀成线索规律（<a href=\"#/learn\">经验库</a>），越用越会。" + "</p>" +
'<form class="bigsearch" id="homeSearch"><span class="strip" aria-hidden="true">元宵灯谜</span>' +
'<div class="bigsearch-title">AI 解谜助手</div>' +
solveFormHtml("hface", "hcat", loadDraft().face || "", loadDraft().cat || "", "hhint", loadDraft().hint || "") +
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
'<div class="stat"><b id="statLearn">…</b><span>经验库（已学解析）</span></div>' +
'<div class="stat"><b>' + D.sources.length + "</b><span>整合来源</span></div>" +
'<div class="stat"><b>' + saved.length + "</b><span>我的收藏作答（本机）</span></div></div>" +
'<div class="cards">' +
card("#/solve", "AI 解谜助手（主入口）", "输入谜面+谜目：检索站内经验后智能作答，谜底+方法链+别解点+扣合") +
card("#/learn", "经验库 · 自我迭代", "补一条解析系统就学会：入库、生成线索规律、回放自评、解题复盘") +
card("#/think", "思考复盘 · 按模型分类", "每次 AI 调用的完整思考过程只存本机，可按模型筛选、导出 MD 复盘迭代") +
card("#/methods", "方法库", "七大类 40 法 + 谜格体系完整存放，算子、线索词、例谜、关系跳转") +
card("#/bank", "题库", "字谜 2.7 万 / 歇后语 1.4 万 / 例谜（含手册29例）/ 我的题库，分页浏览搜索") +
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
bindPasteSplit("hface", "hcat", "hhint"); bindDraft("hface", "hcat", "hhint"); bindImageOcr("hface", "hcat", "hhint");
document.getElementById("homeSearch").onsubmit = function (e) {
e.preventDefault();
var p = parseQuery(document.getElementById("hface").value, document.getElementById("hcat").value);
var hh = document.getElementById("hhint").value.trim(); saveDraft(p.face, p.cat, hh);
location.hash = "#/solve" + (p.face? "?q=" + encodeURIComponent(p.face) +
(p.cat? "&cat=" + encodeURIComponent(p.cat): "") +
(hh? "&hint=" + encodeURIComponent(hh): ""): "");
};
loadMeta().then(function (meta) {
var set = function (id, v) { var el = document.getElementById(id); if (el) el.textContent = v.toLocaleString("zh-CN");};
set("statRiddles", meta.counts.riddles); set("statXiehouyu", meta.counts.xiehouyu); set("statHanzi", meta.counts.hanzi);
}).catch(function () {});
loadLearning().then(function () {
var el = document.getElementById("statLearn");
if (el) el.textContent = learnModel().items.length.toLocaleString("zh-CN");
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
var hasQs = !!(qs.get("q") || qs.get("cat") || qs.get("hint"));
var draft = hasQs ? {} : loadDraft();
var parsed = parseQuery(qs.get("q") || draft.face || "", qs.get("cat") || draft.cat || "");
var initHint = qs.get("hint") || draft.hint || "";
if (hasQs) saveDraft(parsed.face, parsed.cat, initHint);
var cfg = llmCfg();
app.innerHTML = crumb([["AI 解谜助手"]]) + "<h1>AI 解谜助手</h1>" +
'<p class="lede">输入谜面与谜目：站内检索线索词/迁移信号/对应表命中的候选方法、字谜+歇后语+例谜相似检索、' +
"汉字库笔画与部件离线校验（大题库分片按需加载，首次检索稍等）；" +
(cfg.key? "已接入模型，可在此基础上智能作答。":
'尚未接入模型——先看站内检索结果，去 <a href="#/settings">模型设置</a> 填自己的 Key 可解锁完整作答。') + "</p>" +
'<form class="bigsearch" id="solveForm"><span class="strip" aria-hidden="true">元宵灯谜</span>' +
solveFormHtml("face", "cat", parsed.face, parsed.cat, "hint", initHint) + "</form>" +
'<div id="solveOut"></div>' + savedHtml();
bindSaved(app);
var runSeq = 0;
function run() {
var p = parseQuery(document.getElementById("face").value, document.getElementById("cat").value);
p.hint = document.getElementById("hint").value.trim(); saveDraft(p.face, p.cat, p.hint);
document.getElementById("face").value = p.face;
document.getElementById("cat").value = p.cat;
var out = document.getElementById("solveOut");
if (!p.face) { out.innerHTML = '<div class="notice">先输入谜面。也可以去<a href="#/bank">题库</a>浏览，或在<a href="#/methods">方法库</a>查方法。</div>'; return;}
var seq = ++runSeq;
out.innerHTML = '<div class="notice">正在加载大题库分片并检索（字谜/歇后语/汉字库/对应表）…</div>';
var t0 = performance.now();
Promise.all([loadExtra(), loadKind("riddles"), loadKind("xiehouyu"), loadHanzi(), loadLearning()])
.then(function (parts) {
if (seq!== runSeq) return;
var extra = parts[0], big = { riddles: parts[1], xiehouyu: parts[2]}, hanzi = parts[3];
var tLoad = performance.now();
var corr = corrHits(p.face, extra);
var signals = signalHits(p.face, p.cat, extra);
var recs = recommendMethods(p.face, p.cat, extra, corr, signals, null, null, p.hint);
var recIds = recs.map(function (r) { return r.id;});
var lm = learnModel();
var hint = (lm && lm.enabled) ? learnHint(p.face, p.cat, lm) : { boost: {}, why: {}, rules: [] };
var sims = bigSimilar(p.face, p.cat, recIds, extra, big);
var learnedSims = sims.filter(function (x) { return x.learned; }).slice(0, 3);
var hz = hanziChecks(p.face, p.cat, sims, hanzi);
var kwUnits = searchUnits(p.face).slice(0, 6);
var partHits = partsFor(p.face, 14);
var ms = Math.max(1, Math.round(performance.now() - tLoad));
var loadMs = Math.round(tLoad - t0);
var exacts = sims.filter(function (x) { return x.score >= 100;});
var html = '<p class="meta">谜面「' + esc(p.face) + "」" + (p.cat? " · 谜目「" + esc(p.cat) + "」": "") +
(p.hint? " · 提示「" + esc(p.hint) + "」": "") +
" · 大题库检索用时约 " + ms + " ms（分片加载 " + loadMs + " ms，缓存后近乎为零）" +
" · 经验库 " + (lm? lm.items.length: 0) + " 条解析 / " + (lm? Object.keys(lm.cues).length: 0) +
" 条线索规律（策略 " + esc(lm? lm.strategy: "-") + "）" +
' · <a href="#/learn">去补解析让它学</a></p>';
if (exacts.length) {
html += '<div class="notice"><b>原题命中</b>：' + exacts.map(function (x) {
return "谜底「<b>" + esc(x.answer) + "</b>」" + (x.candidate? "（待核候选，非确解）": "") +
"（来源：" + esc(x.source) + "）" + (x.note? "；" + esc(x.note): "");
}).join("<br>") + "</div>";
if (exacts.some(function (x) { return x.learned; }))
html += '<p class="meta">其中标「已学解析」的是经验库/我的题库条目：谜底与解析来自你确认过的谜题，可直接采用。</p>';
}
var secRecs = "", secSims = "", secHanzi = "", secCorr = "", secParts = "", secUnits = "", secAI = "";
secRecs += "<h2>候选方法推荐（线索词 / 迁移信号 / 对应表 / 已学经验）</h2>";
if (recs.length) {
secRecs += "<table><tr><th>方法</th><th>大类</th><th>推荐理由</th><th>操作要点</th><th></th></tr>" +
recs.map(function (r) {
var u = unitById[r.id], cls = methodClass[r.id];
return "<tr><td>" + tags([r.id]) + "</td><td>" + esc(cls? cls.name: "") + "</td><td>" +
esc(r.reasons.slice(0, 3).join("；") + (r.reasons.length > 3? "…": "")) + "</td><td>" + esc(u.io? u.io.operation: u.summary) +
'</td><td><a href="#/bank?tab=example&m=' + r.id + '">本法题</a></td></tr>';
}).join("") + "</table>";
} else {
secRecs += '<div class="notice">线索词未直接命中：多半是会意/借代类（无标记词，靠别解）。建议先顿读找别解，再看下方相似例谜与相关单元。</div>';
}
if (hint.rules.length) {
var shownRules = hint.rules.filter(function (r) { return r.share >= 0.2; }).slice(0, 6);
secRecs += shownRules.length ? '<p class="meta">已学规律命中：' + shownRules.map(function (r) {
  return esc(r.cat ? ("谜目「" + r.token + "」→ " + methodName(r.method) + "（" + r.n + " 例）")
    : ("「" + r.token + "」→ " + methodName(r.method) + "（" + r.n + " 例）"));
}).join("；") + "。规律只调候选顺序，不作答案证据。</p>" : "";
}
secSims += "<h2>相似检索（字谜 2.7 万 + 歇后语 1.4 万 + 例谜）</h2>";
secSims += sims.length? SIM_TABLE_HEAD + sims.map(simRow).join("") + "</table>"
: '<div class="notice">大题库暂无足够相似的条目。方法推荐与 AI 作答仍可参考。</div>';
secHanzi += "<h2>汉字离线校验（笔画 / 部件 / 谐音）</h2>";
secHanzi += '<p class="meta">谜面逐字：' + hz.faceInfo.map(function (x) {
return x.ch + (x.strokes? "（" + x.strokes + "画" + (x.decomp? " " + x.decomp: "") +
(x.pinyin? " " + x.pinyin: "") + "）": "（汉字库未收）");
}).join(" ") + (hz.need? " · 谜目要求 <b>" + hz.need + " 笔</b>": "") + "</p>";
if (hz.rows.length) {
secHanzi += "<table><tr><th>候选字</th><th>笔画校验</th><th>部件（IDS）</th><th>与谜面部件重合</th><th>拼音 / 谐音线索</th></tr>" +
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
secHanzi += '<p class="meta">部件候选字（' + (hz.need? hz.need + " 画且": "") +
"与谜面字部件重合，仅作离合线索、非谜底断言）：" +
hz.compCands.map(function (c) {
return '<span class="tag hot">' + esc(c.ch) + " " + c.strokes + "画 " + esc(c.decomp) +
"（重合 " + esc(c.overlap.join("")) + "）</span>";
}).join("") + "</p>";
}
secCorr += "<h2>对应表与迁移信号</h2>";
if (corr.length || signals.length) {
secCorr += "<table><tr><th>命中词</th><th>类别</th><th>对应关系 / 操作</th><th>推荐方法</th></tr>" +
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
secCorr += '<div class="notice">谜面未命中对应表（地支生肖/天干五行/地名简称/年龄别称/借代集）与迁移信号词。</div>';
}
if (partHits.length) {
secParts += "<h2>解析部件库命中（可套用积木）</h2><table><tr><th>命中触发</th><th>部件</th><th>操作（解析片段）</th><th>来源题</th></tr>" +
partHits.map(function (x) {
return "<tr><td><b>" + esc(x.hit) + "</b></td><td><b>" + esc(x.p.part) + "</b></td><td>" +
esc(x.p.op) + "</td><td>" + esc(x.p.from) + "</td></tr>";
}).join("") + "</table>" +
'<p class="meta">部件来自已确认题目的解析拆解：新题含相同字/词时可直接套用再组合，但须与全题逐段扣合、笔画与面底不犯复核，套不通就弃。</p>';
}
if (kwUnits.length) {
secUnits += "<h2>相关知识单元</h2><table><tr><th>编号</th><th>标题</th><th>摘要</th></tr>" +
kwUnits.map(function (u) {
return "<tr><td>" + u.id + '</td><td><a href="#/unit/' + u.id + '"><b>' + esc(u.title) +
"</b></a></td><td>" + esc(u.summary) + "</td></tr>";}).join("") + "</table>";
}
secAI += "<h2>智能作答（检索增强）</h2><div id=\"aiSolve\">";
if (cfg.key) {
secAI += '<p class="meta">将以《中文灯谜解题手册·01》提示词为基底，把站内检索到的方法算子、相似条目、对应表、汉字校验组装成提示词，' +
"发给你的模型（" + esc(cfg.model) + "）作答；结果经面底不犯/字数/笔画自动校验，不合格标存疑，推断与疑点须注明。</p>" +
'<div class="btnrow"><button class="btn" id="aiSolveBtn">让 AI 依据站内经验作答</button></div><div id="aiSolveOut"></div>';
} else {
secAI += '<div class="notice">未接入大模型：下方站内检索即离线辅助。去 <a href="#/settings">模型设置</a> ' +
"选渠道填自己的 Key（只存本机），即可解锁检索增强作答（谜底+方法链+别解点+扣合说明+疑点）。</div>";
}
secAI += "</div>";
/* 结果顺序：①智能作答 ②候选方法推荐，其后相似/校验/对应/解析部件/相关单元；序号按实际出现的板块连续编号 */
var secOrder = [secAI, secRecs, secSims, secHanzi, secCorr, secParts, secUnits];
var circled = ["①","②","③","④","⑤","⑥","⑦"]; var secNo = 0;
secOrder.forEach(function (sec) { if (sec) html += sec.replace("<h2>", "<h2>" + circled[secNo++] + " "); });
out.innerHTML = html;
bindReveal(out);
var btn = document.getElementById("aiSolveBtn");
if (btn) btn.onclick = function () {
aiSolve(p, { recs: recs, sims: sims, corr: corr, signals: signals, hz: hz, extra: extra,
  learned: learnedSims, parts: partHits, rules: hint.rules.filter(function (r) { return r.share >= 0.15; }),
  strategy: lm? lm.strategy: "" }, btn);
};
}).catch(function (err) {
if (seq!== runSeq) return;
out.innerHTML = '<div class="notice">大题库加载失败：' + esc(err.message) +
"。请检查网络后重试；方法库与站内例谜仍可查阅。</div>";
});
}
bindPasteSplit("face", "cat", "hint"); bindDraft("face", "cat", "hint"); bindImageOcr("face", "cat", "hint");
document.getElementById("solveForm").onsubmit = function (e) { e.preventDefault(); run();};
if (parsed.face) run();
}
function aiSolve(p, ctx, btn) {
var cfg = llmCfg(), out = document.getElementById("aiSolveOut");
btn.disabled = true; var btnTxt = btn.textContent; btn.textContent = "🏮 点灯作答中…";
out.innerHTML = '<div class="notice lantern-loading"><span class="flame">🏮</span><span>正在调用你的模型（' + esc(cfg.model) +
"），流式输出边生成边显示；推理型模型思考阶段可能较久。</span></div>" +
'<pre class="streambox" id="aiStream" hidden></pre>';
/* v2.10.0 上下文精简：去重（已学⊂相似只留一份）、限量（部件14→6、信号+对应表合计≤4、
   汉字候选5+8→3+5）、删线索规律段（与方法理由重复）、空板块不输出。满额约4949→约2400字。 */
var methodCtx = ctx.recs.slice(0, 3).map(function (r) {
var u = unitById[r.id];
return "- " + u.title + "（" + r.reasons.slice(0, 2).join("；") + "）" +
(u.io? " 操作:" + u.io.operation : " " + u.summary);
}).join("\n");
var simTop = ctx.sims.slice(0, 3);
var simCtx = simTop.map(function (x) {
return "- 谜面「" + x.face + "」谜目「" + x.cat + "」谜底「" + x.answer + "」" +
(x.candidate? "（待核候选，非确解）": "") +
(x.explain? " 扣合:" + String(x.explain).slice(0, 60): "");
}).join("\n");
/* 已学经验只补相似 top3 之外的，避免同题两份解析重复注入 */
var simKeys = {}; simTop.forEach(function (x) { simKeys[norm(x.face) + "|" + norm(x.answer)] = 1; });
var learnedCtx = (ctx.learned || []).filter(function (x) {
return !simKeys[norm(x.face) + "|" + norm(x.answer)];
}).slice(0, 2).map(function (x) {
return "- 谜面「" + x.face + "」谜目「" + x.cat + "」谜底「" + x.answer + "」" +
(x.explain? "\n  已学解析：" + String(x.explain).slice(0, 160): "");
}).join("\n");
var partCtx = (ctx.parts || []).slice(0, 6).map(function (x) {
return "- 触发「" + x.hit + "」→部件「" + x.p.part + "」：" + String(x.p.op).slice(0, 60);
}).join("\n");
var corrCtx = ctx.signals.map(function (sh) {
return "- 迁移信号「" + sh.words.join("/") + "」→" + sh.sig.op;
}).concat(ctx.corr.map(function (e) {
return "- 对应表「" + e.w + "」（" + e.k + "）：" + e.r;
})).slice(0, 4).join("\n");
var reflectText = reflectCtx(p.face, p.cat, p.hint);
var hz = ctx.hz;
var hzCtx = (hz.need? "谜目要求 " + hz.need + " 笔，候选字笔画须逐一核对。\n": "") +
hz.rows.slice(0, 3).map(function (r) {
return "- 候选字「" + r.ch + "」" + r.strokes + "画 部件" + (r.decomp || "未知") +
(r.overlap.length? " 与谜面部件重合:" + r.overlap.join("、"): "") +
(r.pyHit.length? " 谐音线索:" + r.pyHit.join("、"): "");
}).join("\n") +
(hz.compCands.length? "\n部件候选字（仅离合线索）：" +
hz.compCands.slice(0, 5).map(function (c) { return c.ch + "(" + c.strokes + "画 " + c.decomp + ")";}).join(" "): "");
var sys = SOLVE_SYSTEM_PROMPT +
(p.hint? "\n本题提示「" + p.hint + "」：methods 须含提示对应方法（谜格填 grid），解析说明如何扣合提示。" : "");
var user = "谜面：" + p.face + "\n谜目：" + (p.cat || "未给出") + "\n" +
(p.hint? "提示：" + p.hint + "\n": "") +
(methodCtx ? "\n候选方法：\n" + methodCtx + "\n" : "") +
(simCtx ? "\n相似例谜：\n" + simCtx + "\n" : "") +
(learnedCtx ? "\n已学解析：\n" + learnedCtx + "\n" : "") +
(partCtx ? "\n解析部件（可套用积木）：\n" + partCtx + "\n" : "") +
(reflectText ? "\n错题反思规律（避开同类错误）：\n" + reflectText + "\n" : "") +
(corrCtx ? "\n对应表与迁移信号：\n" + corrCtx + "\n" : "") +
(hzCtx ? "\n汉字校验：\n" + hzCtx + "\n" : "") +
"\n题目重申：谜面「" + p.face + "」谜目「" + (p.cat || "未给出") + "」" +
(p.hint? "提示「" + p.hint + "」": "") + "\n" +
'输出 JSON（先扣合后谜底，steps/reassembly 必填）：' +
'{"steps":[{"segment":"谜面原文片段","detail":"原文片段→操作→所得部件","result":"中间结果"}],' +
'"reassembly":"部件如何拼回谜底","answer":"谜底或暂猜","grid":null,"methods":["主法","辅法"],' +
'"check":"面底不犯/双向覆盖/唯一性/别解支点一句话","confidence":"高|中|中低|低|存疑","notes":"疑点（无则空）"}。' +
'steps 逐段覆盖谜面每段（衬字在 detail 注明）。';
callLLMJSON(cfg, [{ role: "system", content: sys}, { role: "user", content: user}], 3000, streamRender("aiStream"), { requireSteps: true, face: p.face, cat: p.cat, hint: p.hint,
  think: { kind: "智能作答", face: p.face, cat: p.cat, hint: p.hint || "" } })
.then(function (r) {
var errs = validateRiddle({ face: p.face, answer: r.answer, category: p.cat})
  .concat(validateAnalysis(p.face, p.cat, r));
var conf = r.confidence == null ? "未给出" :
  (typeof r.confidence === "number" ? Math.round(r.confidence * 100) + "%" : String(r.confidence));
var methods = r.methods || r.methodChain || [];
var steps = Array.isArray(r.steps) ? r.steps : [];
var val = r.validation || {};
out.innerHTML =
'<div class="riddlebox">' +
(!steps.length || !r.reassembly || r.reassembly === "未给出"
  ? '<div class="notice" style="border-color:var(--bad)"><b>⚠ 解析不完整：</b>本次' +
    (!steps.length ? "无逐段扣合 steps" : "有 steps") +
    (!r.reassembly || r.reassembly === "未给出" ? "、无重组验证" : "") +
    "，自动校验存疑（u44）。谜底仅为候选，未经逐段扣合核验，不可当确解收藏/学习" +
    (r._stepsSupplementTried ? "（已自动追问补解析一次仍未补齐）" : "") + "。</div>"
  : (r._salvaged || r._stepsSupplemented
    ? '<div class="notice">解析经' + (r._stepsSupplemented ? "自动追问补齐" : "原文打捞组装") + "，请核对扣合是否成立。</div>" : "")) +
'<div class="cat">AI 作答 · 置信度 ' + esc(conf) +
(errs.length? ' · <span style="color:var(--bad)">自动校验存疑：' + esc(errs.join("；")) + "</span>": " · 自动校验通过") +
(ctx.strategy? ' · 经验策略 ' + esc(ctx.strategy): "") +
'</div><div class="face">谜底：' + esc(r.answer || "（空）") + "</div>" +
"<p><b>谜格：</b>" + esc(r.grid || "无格") +
"　<b>方法（主+辅）：</b>" + esc(methods.join(" + ") || "未给出") + "</p>" +
(steps.length ? "<table><tr><th>谜面分段</th><th>操作</th><th>部件/笔画级说明</th><th>中间结果</th></tr>" +
  steps.map(function (st) {
    return "<tr><td>" + esc(st.segment || "") + "</td><td>" + esc(st.operation || "") +
      "</td><td>" + esc(st.detail || "") + "</td><td>" + esc(st.result || "") + "</td></tr>";
  }).join("") + "</table>" : "<p><b>逐段扣合：</b>" + esc(r.explain || "未给出") + "</p>") +
"<p><b>重组验证：</b>" + esc(r.reassembly || "未给出") + "</p>" +
"<p><b>校验：</b>" + esc(r.check || val["别解支点"] || r.alternativeReading || "未给出") + "</p>" +
((r.notes || r.doubt) ? "<p><b>存疑/备注：</b>" + esc(r.notes || r.doubt) + "</p>" : "") +
'<div class="btnrow"><button class="btn" id="saveAi">收藏本次作答</button>' +
'<button class="btn plain" id="verdictOk">✓ 这条对，收进题库并学习</button>' +
'<button class="btn plain" id="markWrong">✗ 答错了，告诉它正确答案</button>' +
'<a class="btn plain" href="#/think" style="text-decoration:none">🧠 本次思考已记录 · 去复盘</a></div>' +
'<div id="correctBox"></div>' +
'<div id="followBox"><h3>继续追问</h3>' +
'<p class="meta">作答有问题就指出问题让它修正：只给了谜底、解析某步不对、谜目没验证等。历轮追问与修正都保留，满意后一键存经验库；仍答错点上方「✗ 答错了」走二次反思（以最新修正版为准）。</p>' +
'<div id="followRounds"></div>' +
'<div class="btnrow" style="margin:8px 0">' +
'<button class="btn plain small followChip" type="button" data-q="你只给了谜底，没有逐段扣合解析。请补全逐字解析、组合过程和谜目验证。">只给了谜底，补解析</button>' +
'<button class="btn plain small followChip" type="button" data-q="你的解析有问题，请逐段重新核对扣合是否成立，不成立的段重做，并说明改了哪步。">解析不对，逐段重核</button>' +
'<button class="btn plain small followChip" type="button" data-q="你没有验证谜目。请逐项核对笔画/字数/类别/谜格是否符合谜目，不符合就换候选。">谜目没验证，逐项核</button></div>' +
'<div class="solve-field"><label for="followQ">追问（指出问题）</label>' +
'<textarea id="followQ" rows="3" placeholder="例：第二段扣合不对，『东去』应该取左边部件，请重做并补谜目验证" aria-label="追问"></textarea></div>' +
ocrMiniHtml("问题截图拖进来、点进追问框粘贴截图、或点按钮上传，识别文字填入追问框。") +
'<div class="btnrow" style="margin:8px 0 0"><button class="btn" id="followSend">发送追问，让它修正</button>' +
'<button class="btn plain" id="followSave" disabled>✓ 修正满意，存进经验库</button></div>' +
'<div class="feedback" id="followFb"></div></div>' +
'<div class="feedback" id="saveFb"></div></div>';
/* 先留一条解题记录（判定未定），✓/✗ 再补写结论 */
var rec = solveLogAdd({ face: p.face, cat: p.cat, answer: r.answer, methods: methods,
  source: "ai", verdict: null, tags: errs, strategy: ctx.strategy });
/* 当前最新版作答：追问修正后更新，收藏/✓/✗二次反思都以最新版为准 */
var cur = { r: r, methods: methods, errs: errs };
var followRounds = [];
document.getElementById("saveAi").onclick = function () {
saveAnswer({ face: p.face, cat: p.cat, answer: cur.r.answer,
explain: analysisText(cur.r) || cur.r.explain || "",
methodChain: cur.methods, alternativeReading: (cur.r.validation || {})["别解支点"] || "",
source: "ai", correct: null, note: cur.errs.length? "校验存疑：" + cur.errs.join("；"): ""});
var fb = document.getElementById("saveFb");
fb.className = "feedback show ok"; fb.textContent = "已收藏到本机（下方收藏列表可导出 JSON）。";
refreshSaved();
};
/* ✓ 判定答对：记入解题记录，并把题+解析存进我的题库（之后解题直接调用） */
document.getElementById("verdictOk").onclick = function () {
solveLogVerdict(rec.id, "right");
var res = learnAdd([{ face: p.face, cat: p.cat, answer: cur.r.answer,
  explain: analysisText(cur.r) || "（用户确认作答正确，未补充解析）",
  methods: cur.methods.map(methodIdOf).filter(Boolean), source: followRounds.length ? "追问修正·用户确认" : "AI作答·用户确认" }], "verdict", true);
var fb = document.getElementById("saveFb");
fb.className = "feedback show ok";
fb.innerHTML = "已记入解题记录（答对）。" + (res.added.length
  ? "题目与解析已存进「<a href=\"#/learn\">我的题库</a>」，之后的同类题会调用这条经验。"
  : "题库中已有同面同目的条目：" + esc(res.skipped.join("；")));
refreshSaved();
};
/* ✗ 答错了：填正解+解析（可粘贴整段自动识别），同一模型二次反思总结规律存经验库 */
document.getElementById("markWrong").onclick = function () {
document.getElementById("correctBox").innerHTML =
'<div class="solve-field"><label for="correctAns">正确谜底</label>' +
'<input type="text" id="correctAns" placeholder="正确答案" autocomplete="off" aria-label="正确谜底"></div>' +
'<div class="solve-field"><label for="correctNote">解析（可选：只填正确答案也可以，模型会按正解反推扣合，推不通标疑点；也可粘贴整段「谜底：… 解析：…」自动识别）</label>' +
'<textarea id="correctNote" rows="3" placeholder="可留空。例：记者前去——记去讠剩己；提到约见——提+约(+勺)成昀…" aria-label="解析（可选）"></textarea></div>' +
ocrMiniHtml("正解/解析截图拖进来、点进上面输入框粘贴截图、或点按钮上传：整段带「谜底：/解析：」自动拆，正解填正解框、解析填解析框。") +
'<label class="meta"><input type="checkbox" id="correctToBank" checked> 同时把正确答案与解析存进我的题库</label>' +
'<div class="btnrow" style="margin:8px 0 0"><button class="btn" id="saveCorrect">告诉它并二次反思</button>' +
'<button class="btn plain" id="saveCorrectOnly">只存正解，不反思</button></div>' +
'<div id="reflectOut"></div><div class="feedback" id="correctFb"></div>';
/* 粘贴整段自动识别谜底/解析（复用 parseEntry），只在带标签时拦截 */
["correctAns", "correctNote"].forEach(function (id) {
  document.getElementById(id).addEventListener("paste", function (e) {
    var text = (e.clipboardData || window.clipboardData).getData("text");
    if (!/(谜底|答案|解析|谜法|扣合)\s*[：:]/.test(text)) return;
    var parsed = parseEntry(text);
    if (!parsed.answer && !parsed.explain) return;
    e.preventDefault();
    if (parsed.answer) document.getElementById("correctAns").value = parsed.answer;
    if (parsed.explain) document.getElementById("correctNote").value = parsed.explain;
    var fb0 = document.getElementById("correctFb");
    fb0.className = "feedback show ok";
    fb0.textContent = "已自动识别填入：谜底「" + (parsed.answer || "未识别") + "」· 解析 " +
      (parsed.explain ? parsed.explain.length + " 字" : "未识别") + "，请核对。";
  });
});
bindOcrMini(document.getElementById("correctBox"), function (text) {
  return applyOcrCorrect(text, document.getElementById("correctAns"), document.getElementById("correctNote"));
}, [document.getElementById("correctAns"), document.getElementById("correctNote")]);
function submitCorrect(doReflect) {
var ans = document.getElementById("correctAns").value.trim();
var exp = document.getElementById("correctNote").value.trim();
var toBank = document.getElementById("correctToBank").checked;
var fb2 = document.getElementById("correctFb");
var draft = { face: p.face, cat: p.cat, answer: ans, explain: exp };
var v = validateLearnEntry(draft);
if (v.errors.length) {
  fb2.className = "feedback show bad"; fb2.textContent = "先修正：" + v.errors.join("；");
  return;
}
solveLogVerdict(rec.id, "wrong", { tags: (errs || []).concat(["用户判定错误"]), corrected: ans });
var bankNote = "";
if (toBank && (exp || !doReflect)) {
  var res = learnAdd([{ face: p.face, cat: p.cat, answer: ans, explain: exp, source: "用户纠错" }], "verdict", true);
  bankNote = res.added.length
    ? "正解已存进我的题库（识别方法：" + (res.added[0].methods.length
        ? res.added[0].methods.map(methodName).join("、") : "未识别，仍作相似例") + "）。"
    : "题库未新增：" + res.skipped.join("；") + "。";
  refreshSaved();
}
if (!doReflect) {
  fb2.className = "feedback show ok";
  fb2.innerHTML = esc(bankNote || "已记入解题记录（答错）。") +
    (v.warnings.length ? "<br><span class=\"meta\">提示：" + esc(v.warnings.join("；")) + "</span>" : "");
  return;
}
var cfg2 = llmCfg();
if (!cfg2.key) {
  fb2.className = "feedback show bad";
  fb2.textContent = bankNote + "未接入模型，无法二次反思；去模型设置填 Key 后再点。";
  return;
}
/* 错误思考摘要：取本次智能作答思考记录（完整思考截取），无则用 AI 作答解析 */
var thinkRec = thinkLoad().filter(function (x) {
  return (x.kind === "智能作答" || x.kind === "追问修正") && norm(x.face) === norm(p.face);
})[0];
var wrongSummary = (thinkRec && thinkRec.reasoning)
  ? thinkRec.reasoning.slice(0, 600) + (thinkRec.reasoning.length > 900
      ? " …… " + thinkRec.reasoning.slice(-300) : "")
  : (analysisText(cur.r) || cur.r.explain || "（无解析）") +
    (cur.methods.length ? "；自报方法：" + cur.methods.join("、") : "");
var btnR = document.getElementById("saveCorrect");
btnR.disabled = true; var btnRTxt = btnR.textContent; btnR.textContent = "🏮 反思中…";
var rout = document.getElementById("reflectOut");
rout.innerHTML = '<div class="notice lantern-loading"><span class="flame">🏮</span><span>已把正解告诉 ' +
  esc(cfg2.model) + '，正在二次反思错因与规律…</span></div>' +
  '<pre class="streambox" id="reflectStream" hidden></pre>';
fb2.className = "feedback"; fb2.textContent = "";
runReflect({ cfg: cfg2, p: p, wrongAnswer: cur.r.answer, wrongSummary: wrongSummary,
  ans: ans, exp: exp, onDelta: streamRender("reflectStream"),
  thinkId: thinkRec ? thinkRec.id : "" })
.then(function (out) {
  var refl = out.refl, modelKey = out.modelKey;
  if (toBank && !exp) {
    var res2 = learnAdd([{ face: p.face, cat: p.cat, answer: ans,
      explain: refl.derivedExplain || "", source: "用户纠错·只给正解" }], "verdict", true);
    bankNote = res2.added.length
      ? "正解已存进我的题库" + (refl.derivedExplain ? "（附模型反推解析）" : "") + "。"
      : "题库未新增：" + res2.skipped.join("；") + "。";
    refreshSaved();
  }
  rout.innerHTML = reflectResultHtml(refl, modelKey, bankNote);
  fb2.className = "feedback show ok";
  fb2.textContent = "反思完成，规律已存入经验库（按模型 " + modelKey + " 标注）" +
    (exp ? "。" : "；本次只给了正确答案，解析由模型反推" + (refl.doubt ? "，含疑点标注。" : "。"));
})
.catch(function (err) {
  rout.innerHTML = "";
  fb2.className = "feedback show bad";
  fb2.textContent = bankNote + "二次反思失败：" + err.message + "。" + llmErrHint(err, cfg2) + "可重试。";
})
.then(function () { btnR.disabled = false; btnR.textContent = btnRTxt; });
}
document.getElementById("saveCorrect").onclick = function () { submitCorrect(true); };
document.getElementById("saveCorrectOnly").onclick = function () { submitCorrect(false); };
};
/* 继续追问：多轮对话式，历轮保留；每轮同一模型修正补全，进思考记录（追问修正） */
document.querySelectorAll(".followChip").forEach(function (chip) {
  chip.onclick = function () {
    var qEl = document.getElementById("followQ");
    qEl.value = chip.getAttribute("data-q") || "";
    qEl.focus();
  };
});
bindOcrMini(document.getElementById("followBox"), function (text) {
  var t = String(text || "").trim();
  if (!t) return "没识别出文字，换一张清晰点的图试试。";
  document.getElementById("followQ").value = t;
  return "已把识别文字填入追问框，请核对后发送。";
}, [document.getElementById("followQ")]);
document.getElementById("followSend").onclick = function () {
  var qEl = document.getElementById("followQ"), question = qEl.value.trim();
  var fbF = document.getElementById("followFb");
  if (!question) {
    fbF.className = "feedback show bad";
    fbF.textContent = "先写追问：指出哪里有问题（只给谜底/解析不对/谜目没验证等），或点上方快捷追问。";
    qEl.focus(); return;
  }
  var cfgF = llmCfg();
  if (!cfgF.key) {
    fbF.className = "feedback show bad";
    fbF.textContent = "未接入模型，无法追问修正；去模型设置填 Key 后再点。";
    return;
  }
  var sendBtn = document.getElementById("followSend");
  sendBtn.disabled = true; var sendTxt = sendBtn.textContent; sendBtn.textContent = "🏮 修正中…";
  var roundsEl = document.getElementById("followRounds");
  var roundNo = followRounds.length + 1;
  var slot = document.createElement("div");
  slot.innerHTML = '<div class="notice"><b>第 ' + roundNo + " 轮追问：</b>" + esc(question) + "</div>" +
    '<div class="notice lantern-loading"><span class="flame">🏮</span><span>已把原题、上一版作答与追问发回 ' +
    esc(cfgF.model) + '，正在修正补全…</span></div>' +
    '<pre class="streambox" id="followStream' + roundNo + '" hidden></pre>';
  roundsEl.appendChild(slot);
  fbF.className = "feedback"; fbF.textContent = "";
  callLLMJSON(cfgF, followMessages(p, r, followRounds, question), 3000,
    streamRender("followStream" + roundNo),
    { requireSteps: true, face: p.face, cat: p.cat, hint: p.hint,
      think: { kind: "追问修正", face: p.face, cat: p.cat, hint: p.hint || "" } })
  .then(function (r2) {
    var errs2 = validateRiddle({ face: p.face, answer: r2.answer, category: p.cat })
      .concat(validateAnalysis(p.face, p.cat, r2));
    var methods2 = r2.methods || r2.methodChain || [];
    followRounds.push({ q: question, r: r2 });
    cur = { r: r2, methods: methods2, errs: errs2 };
    slot.innerHTML = '<div class="notice"><b>第 ' + roundNo + " 轮追问：</b>" + esc(question) + "</div>" +
      followResultHtml(r2, errs2, roundNo);
    qEl.value = "";
    document.getElementById("followSave").disabled = false;
    fbF.className = "feedback show ok";
    fbF.innerHTML = "第 " + roundNo + " 轮修正完成（思考已记录，类型：追问修正，见<a href=\"#/think\">思考复盘</a>）。" +
      "满意点「✓ 修正满意，存进经验库」；还有问题继续追问；答错点上方「✗ 答错了」二次反思。";
  })
  .catch(function (err) {
    slot.innerHTML = '<div class="notice"><b>第 ' + roundNo + " 轮追问：</b>" + esc(question) + "</div>";
    fbF.className = "feedback show bad";
    fbF.textContent = "追问修正失败：" + err.message + "。" + llmErrHint(err, cfgF) + "追问内容已保留，可重试。";
  })
  .then(function () { sendBtn.disabled = false; sendBtn.textContent = sendTxt; });
};
/* 修正满意一键存经验库（最新修正版） */
document.getElementById("followSave").onclick = function () {
  var fbF = document.getElementById("followFb");
  if (!followRounds.length) return;
  solveLogVerdict(rec.id, "right");
  var res = learnAdd([{ face: p.face, cat: p.cat, answer: cur.r.answer,
    explain: analysisText(cur.r) || cur.r.explain || "（追问修正后用户确认正确）",
    methods: cur.methods.map(methodIdOf).filter(Boolean),
    source: "追问修正·用户确认" }], "verdict", true);
  fbF.className = "feedback show ok";
  fbF.innerHTML = res.added.length
    ? "已存进「<a href=\"#/learn\">经验库</a>」，之后的同类题会调用这条修正经验。"
    : "题库中已有同面同目的条目：" + esc(res.skipped.join("；"));
  refreshSaved();
};

})
.catch(function (err) {
out.innerHTML = '<div class="notice">作答失败：' + esc(err.message) + "。" + esc(llmErrHint(err, cfg)) +
' 站内检索结果仍可参考；可检查 <a href="#/settings">模型设置</a> 后重试。</div>';
})
.then(function () { btn.disabled = false; btn.textContent = btnTxt;});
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
    "「我的题库」是你在经验库里添加或确认过的谜题，解题时同样参与检索。谜底默认隐藏，点开核对。</p>" +
    '<div class="tabs" role="tablist">' +
    [["riddles", "字谜"], ["xiehouyu", "歇后语"], ["example", "例谜（含手册29例）"], ["mine", "我的题库"]].map(function (t) {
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
    '<div style="flex-basis:100%">' + ocrMiniHtml("题目截图拖进来、点进关键词框粘贴截图、或点按钮上传，识别出谜面/谜底填入关键词。") + "</div>" +
    '<button class="btn plain" type="button" id="showAll">显示本页谜底</button></form>' +
    '<div id="bankOut"><div class="notice">加载中…</div></div>' +
    '<div id="quizBox"></div>';
  document.getElementById("bstatus").value = state.status;
  bindOcrMini(document.getElementById("bf"), function (text) {
    var d = parseEntry(text);
    var kw = d.face || d.answer || String(text || "").split(/\n+/)[0].trim().slice(0, 40);
    document.getElementById("bq").value = kw;
    return "已填入关键词「" + kw + "」，点搜索查看。";
  }, [document.getElementById("bq")]);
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
    if (state.tab === "mine") { renderMine(done, fail); return; }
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
  /* 我的题库：经验库里的谜题（含全站经验库 + 本机新增），同样可搜可查解析 */
  function renderMine(done, fail) {
    loadLearning().then(function () {
      var model = learnModel();
      var kw = state.q;
      var rows = model.items.filter(function (x) {
        if (!kw) return true;
        return (x.face + x.answer + (x.cat || "") + (x.explain || "")).indexOf(kw) >= 0;
      });
      var total = rows.length;
      var pages = Math.max(1, Math.ceil(total / PAGE));
      if (state.page > pages) state.page = pages;
      var page = rows.slice((state.page - 1) * PAGE, state.page * PAGE);
      var html = page.length ?
        "<table><tr><th>谜面</th><th>谜目</th><th>谜底</th><th>方法</th><th>解析</th><th>来源</th></tr>" +
        page.map(function (x) {
          return "<tr><td><b>" + esc(x.face) + '</b><div class="meta">' +
            (x.origin === "mine" ? "本机新增" : "全站经验库") + "</div></td><td>" + esc(x.cat || "") +
            '</td><td><span class="ans" hidden>' + esc(x.answer) +
            '</span><button type="button" class="btn plain small reveal">看谜底</button></td><td>' +
            tags(x.methods || []) + '</td><td><span class="exp" hidden>' + esc(x.explain || "（无解析）") +
            '</span><button type="button" class="btn plain small reveal">看解析</button></td><td>' +
            esc(x.source || "") + "</td></tr>";
        }).join("") + "</table>"
        : '<div class="notice">我的题库还没有条目。去<a href="#/learn">经验库</a>添加谜题与解析，或在 AI 作答后点「✓ 这条对」收进来。</div>';
      done(html, total);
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
    clearAllOcrIn(document.getElementById("bf")); /* 清空一并移除图片（v2.10.1） */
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
/* ================= 经验库（自学习 / 复盘 / 题库扩充） ================= */
function learnPack() {
  var model = learnModel();
  return {
    schema: "dengmi-learning-corpus-1",
    exported: new Date().toISOString(),
    note: "并入 learn/corpus.json 的 items 后运行 python3 build_learning.py，即可全站共享",
    items: model.items.map(function (it) {
      return { face: it.face, cat: it.cat, answer: it.answer, methods: it.methods,
               explain: it.explain, source: it.source, at: it.at };
    })
  };
}
/* ---- 个人备份（换设备迁移）：只含本机数据，不含全站经验库与 API Key ---- */
function learnBackup() {
  var st = learnLocal();
  return {
    schema: "dengmi-learn-backup-1",
    version: VER,
    exported: new Date().toISOString(),
    note: "溪寒灯谜个人备份：我的题库、解题记录、错题反思规律、学习开关。恢复只写本机 localStorage，" +
          "不改全站经验库，也不含模型 API Key。",
    settings: { enabled: st.enabled },
    items: st.items.map(function (x) {
      return { face: x.face, cat: x.cat, answer: x.answer, explain: x.explain || "",
               methods: x.methods || [], source: x.source || "", at: x.at || "", note: x.note || "" };
    }),
    log: st.log,
    reflections: st.reflections || []
  };
}
function learnRestorePayload(raw) {
  var p = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!p || typeof p !== "object") throw new Error("备份内容不是 JSON 对象");
  var items = Array.isArray(p) ? p : (Array.isArray(p.items) ? p.items : []);
  return {
    items: items,
    log: (!Array.isArray(p) && Array.isArray(p.log)) ? p.log : [],
    reflections: (!Array.isArray(p) && Array.isArray(p.reflections)) ? p.reflections : [],
    settings: (!Array.isArray(p) && p.settings && typeof p.settings === "object") ? p.settings : {}
  };
}
/* 恢复前预览：按“面+目”算新增/冲突/相同，冲突列出前 5 条 */
function learnBackupPreview(raw) {
  var p = learnRestorePayload(raw);
  var inc = learnItemsOf(p.items, "mine");
  var local = {};
  learnLocal().items.forEach(function (x) { local[norm(x.face) + "|" + norm(x.cat)] = x; });
  var out = { total: inc.length, added: 0, conflict: 0, same: 0,
    log: p.log.length, enabled: p.settings.enabled, conflicts: [] };
  inc.forEach(function (x) {
    var k = norm(x.face) + "|" + norm(x.cat), cur = local[k];
    if (!cur) { out.added++; return; }
    if (norm(cur.answer) === norm(x.answer) && String(cur.explain || "") === String(x.explain || "")) out.same++;
    else {
      out.conflict++;
      if (out.conflicts.length < 5) out.conflicts.push({ face: x.face, from: cur.answer, to: x.answer });
    }
  });
  return out;
}
/* 恢复：merge=本机独有保留、同面同目以备份为准；replace=清空本机题库与记录后写入 */
function learnRestore(raw, mode) {
  var p = learnRestorePayload(raw);
  var inc = learnItemsOf(p.items, "mine").map(function (x) {
    return {
      id: "u" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
      face: x.face, cat: x.cat, answer: x.answer, explain: x.explain, note: x.note || "",
      methods: x.methods, methodNames: x.methods.map(methodName),
      source: x.source || "个人备份", at: x.at || new Date().toISOString().slice(0, 10)
    };
  });
  var st = learnLocal();
  if (mode === "replace") {
    st.items = inc;
    st.log = p.log.slice(0, 300);
    st.reflections = (p.reflections || []).slice(0, 200);
  } else {
    var byKey = {};
    st.items.forEach(function (x) { byKey[norm(x.face) + "|" + norm(x.cat)] = x; });
    inc.forEach(function (x) { byKey[norm(x.face) + "|" + norm(x.cat)] = x; });
    st.items = Object.keys(byKey).map(function (k) { return byKey[k]; });
    var logById = {};
    st.log.concat(p.log).forEach(function (r) {
      if (!r || typeof r !== "object") return;
      var id = r.id || ("x" + hash8(String(r.face) + String(r.at) + String(r.answer)));
      if (!logById[id]) logById[id] = r;
    });
    st.log = Object.keys(logById).map(function (k) { return logById[k]; })
      .sort(function (a, b) { return String(b.at || "").localeCompare(String(a.at || "")); })
      .slice(0, 300);
  }
  if (mode !== "replace" && p.reflections && p.reflections.length) {
    var refByKey = {};
    (st.reflections || []).concat(p.reflections).forEach(function (r) {
      if (!r || typeof r !== "object" || !r.rule) return;
      var k = norm(r.face) + "|" + norm(r.correctAnswer) + "|" + (r.modelKey || "");
      if (!refByKey[k]) refByKey[k] = r;
    });
    st.reflections = Object.keys(refByKey).map(function (k) { return refByKey[k]; })
      .sort(function (a, b) { return String(b.at || "").localeCompare(String(a.at || "")); }).slice(0, 200);
  }
  if (typeof p.settings.enabled === "boolean") st.enabled = p.settings.enabled;
  st.updated = new Date().toISOString();
  learnSaveLocal(st);
  return { items: st.items.length, log: st.log.length, enabled: st.enabled };
}
function learnFlash(kind, html) { return '<div class="feedback show ' + kind + '">' + html + "</div>"; }
function downloadJson(obj, name) {
  var blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
  var a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
}
function learnStepsHtml(item) {
  if (!item.steps || !item.steps.length) return "";
  return "<table><tr><th>谜面分段</th><th>操作</th><th>原文片段</th><th>所得</th></tr>" +
    item.steps.map(function (st) {
      return "<tr><td>" + esc(st.segment || "—") + "</td><td>" + esc(st.operation || "—") +
        "</td><td>" + esc(st.detail || "") + "</td><td>" + esc(st.result || "") + "</td></tr>";
    }).join("") + "</table>";
}
function viewLearn() {
  setTitle("经验库"); navOn("learn");
  /* 首次进入：先取回全站经验库（data/learning.json）再渲染，避免统计与列表先显示 0 */
  if (!_learnCorpus) loadLearning().then(function () {
    if (location.hash.indexOf("#/learn") === 0) viewLearn();
  });
  var st = learnLocal(), model = learnModel();
  var flash = LEARN_FLASH; LEARN_FLASH = "";
  var right = 0, wrong = 0;
  st.log.forEach(function (x) { if (x.verdict === "right") right++; else if (x.verdict === "wrong") wrong++; });
  var acc = (right + wrong) ? Math.round(right * 100 / (right + wrong)) : 0;
  app.innerHTML = crumb([["经验库"]]) + "<h1>经验库 · 让系统越用越会</h1>" +
    '<p class="lede">你为谜题补一条<b>解析</b>，系统就把它读成「谜面分段 → 操作 → 所得」的步骤，' +
    "连同谜底一起存进题库，并在之后的解题里调用：方法推荐加权、相似检索原题命中、提示词注入同类解析。" +
    "本页新增的题目存在本机（localStorage）；导出经验包并入 <code>learn/corpus.json</code> 并运行 " +
    "<code>python3 build_learning.py</code>，就升级为全站共享的经验库。</p>" +
    flash +
    '<div class="stats">' +
    '<div class="stat"><b>' + model.items.length + "</b><span>经验条目（含解析）</span></div>" +
    '<div class="stat"><b>' + model.localCount + "</b><span>我的题库（本机）</span></div>" +
    '<div class="stat"><b>' + Object.keys(model.cues).length + "</b><span>线索规律</span></div>" +
    '<div class="stat"><b>' + (right + wrong) + "</b><span>已判定解题</span></div>" +
    '<div class="stat"><b>' + acc + "%</b><span>判定准确率</span></div>" +
    '<div class="stat"><b>' + esc(model.strategy) + "</b><span>当前策略版本</span></div>" +
    "</div>" +
    '<p class="meta">策略版本随经验条目与规律自动变化（' + esc(model.strategy) + ' = 条目数.规律数.指纹）；' +
    "每次加解析都会生成新策略，并在下方「回放自评」里重算方法推荐命中率。</p>" +

    "<h2>① 添加谜题与解析（系统随即学习）</h2>" +
    '<form class="toolbar" id="learnForm" style="align-items:start">' +
    '<div class="field grow"><label for="lfFace">谜面</label><input type="text" id="lfFace" placeholder="如：记者前去，提到约见" autocomplete="off"></div>' +
    '<div class="field"><label for="lfCat">谜目</label><input type="text" id="lfCat" placeholder="打一人物" autocomplete="off"></div>' +
    '<div class="field"><label for="lfAns">谜底</label><input type="text" id="lfAns" placeholder="纪昀" autocomplete="off"></div>' +
    '<div class="field grow" style="flex-basis:100%"><label for="lfExp">解析（扣合过程，越具体学得越准）</label>' +
    '<textarea id="lfExp" rows="3" placeholder="例：记者前去——记去讠剩「己」、者去耂剩「日」；提到约见——提笔画一，约拆纟＋勺，一加进勺变「匀」，见通现；重组纟＋己＝纪、日＋匀＝昀。"></textarea></div>' +
    '<div class="field"><label for="lfSrc">来源</label><input type="text" id="lfSrc" placeholder="用户提供" autocomplete="off"></div>' +
    '<div style="flex-basis:100%">' + ocrMiniHtml("题目截图拖进来、点进上面任一输入框粘贴截图、或点按钮上传：整段带「谜面：/谜目：/谜底：/解析：」自动拆填各栏。") + "</div>" +
    '<div class="btnrow" style="margin:0"><button class="btn" type="submit">入库并学习</button></div>' +
    "</form>" +
    '<div id="learnOut"></div>' +
    '<h3>或者：粘贴一段自由文本，自动识别</h3>' +
    '<div class="toolbar" style="align-items:start">' +
    '<div class="field grow" style="flex-basis:100%"><label for="learnPaste">支持「谜面/谜目/谜底/解析」分行，也可直接粘贴 AI 解谜结果（谜底/谜法/分段解析）</label>' +
    '<textarea id="learnPaste" rows="3" placeholder="谜面：十字街头门口会&#10;谜目：二字手机APP&#10;谜底：千问&#10;解析：十字取十，街头取首笔撇，撇+十=千；门+口会合成问。"></textarea></div>' +
    '<div class="btnrow" style="margin:0"><button class="btn ghost" type="button" id="learnParseBtn">识别并入库</button>' +
    '<button class="btn ghost" type="button" id="learnOcrBtn">📷 识别图片</button>' +
    '<input type="file" id="learnOcrFile" accept="image/*" hidden>' +
    '<span class="meta" id="learnOcrStatus">题目图片可拖到上方文本框、粘贴截图或点按钮上传，识别文字填进来再入库。</span>' +
    '<div class="ocr-preview" id="learnOcrPreview" data-ocr-clearable hidden><img alt="待识别图片预览">' +
    '<button class="btn ghost small ocr-remove" type="button" id="learnOcrRemove">✕ 移除图片</button></div></div></div>' +

    "<h2>② 备份与迁移</h2>" +
    '<h3>个人备份（换设备 / 重装浏览器）</h3>' +
    '<p class="meta">备份含：我的题库 ' + st.items.length + ' 条、解题记录 ' + st.log.length +
    " 条、学习开关；<b>不含</b>全站经验库与模型 API Key。恢复只写本机，不影响全站数据。" +
    "同面同目的冲突默认以备份为准（合并模式），也可选覆盖模式完全用备份替换。</p>" +
    '<div class="btnrow"><button class="btn" type="button" id="learnBackupExport">导出全量备份</button>' +
    '<button class="btn plain" type="button" id="learnRestorePick">恢复备份文件</button>' +
    '<input type="file" id="learnRestoreFile" accept=".json,application/json" hidden>' +
    '<button class="btn plain" type="button" id="learnBackupPasteBtn">粘贴备份文本</button></div>' +
    '<div id="learnBackupPaste" hidden><div class="field grow" style="margin-top:8px">' +
    '<label for="learnBackupText">把备份 JSON 贴进来（手机→电脑不用传文件）</label>' +
    '<textarea id="learnBackupText" rows="3" placeholder=\'{"schema":"dengmi-learn-backup-1","items":[…],"log":[…],"settings":{"enabled":true}}\'></textarea></div>' +
    '<div class="btnrow"><button class="btn plain" type="button" id="learnBackupPreviewBtn">解析并预览</button></div></div>' +
    '<div id="learnRestoreBox"></div>' +

    '<h3>经验包（贡献全站经验库）</h3>' +
    '<p class="meta">经验包只含条目（面/目/底/方法/解析），格式与 <code>learn/corpus.json</code> 的 items 兼容。' +
    "导入只进本机题库；要全站共享需并入 corpus 后运行 <code>python3 build_learning.py</code> 并升版本发布。</p>" +
    '<div class="btnrow"><button class="btn plain" type="button" id="learnExport">导出经验包</button>' +
    '<button class="btn plain" type="button" id="learnImportBtn">导入经验包文件</button>' +
    '<input type="file" id="learnFile" accept=".json,application/json" hidden></div>' +

    "<h2>③ 已学规律（谜面词 → 方法，出现 ≥2 次才算规律）</h2>" + learnRulesHtml(model) +

    "<h2>④ 我的题库（本机，" + st.items.length + " 条，解题时自动参与检索）</h2>" + learnBankHtml(st) +

    "<h2>⑤ 回放自评（样本内留一法，回归指标）</h2>" +
    '<div id="replayBox"><p class="meta">计算中…</p></div>' +

    "<h2>⑥ 解题记录与复盘</h2>" + learnLogHtml(st) +

    "<h2>⑦ 错题反思规律（二次反思，" + (st.reflections || []).length + " 条）</h2>" + learnReflectHtml(st) +

    "<h2>⑧ 学习开关</h2>" +
    '<label class="meta"><input type="checkbox" id="learnToggle"' + (st.enabled ? " checked" : "") +
    "> 启用经验学习（关闭后解题只用知识库与题库，不用已学经验）</label>" +
    '<div class="btnrow"><button class="btn plain" type="button" id="clearMine">清空我的题库</button>' +
    '<button class="btn plain" type="button" id="clearLog">清空解题记录</button></div>' +
    '<p class="meta">硬规则仍由前端校验：面底相犯、谜目字数、笔画不符会先拦下来，不让错误经验进库。' +
    "解析学不会时（识别不到方法）条目照样保存为相似例，后续补全解析再学。</p>";

  function learnRulesHtml(m) {
    var rows = [];
    Object.keys(m.cues).forEach(function (t) {
      Object.keys(m.cues[t]).forEach(function (mid) {
        rows.push({ t: t, m: mid, n: m.cues[t][mid], share: m.cues[t][mid] / Math.max(1, m.hist[mid] || 1) });
      });
    });
    /* 展示：双字词（≥2 例）优先；单字词要有区分度（占该法 25% 以上）才列出 */
    rows = rows.filter(function (r) { return r.n >= 2 && (r.t.length >= 2 || r.share >= 0.25); });
    rows.sort(function (a, b) {
      var ab = (a.t.length >= 2 ? 0 : 1), bb = (b.t.length >= 2 ? 0 : 1);
      return ab - bb || b.n - a.n || b.share - a.share;
    });
    rows = rows.slice(0, 16);
    if (!rows.length) return '<p class="meta">还没形成规律（同一谜面词至少出现 2 次、且在该法例子里占两成以上）。再补几条解析就会长出来。</p>';
    return '<table><tr><th>谜面词</th><th>关联方法</th><th>出现次数</th><th>占该法例数</th><th>入口</th></tr>' +
      rows.map(function (r) {
        return "<tr><td><b>" + esc(r.t) + "</b></td><td>" + tags([r.m]) + "</td><td>" + r.n +
          "</td><td>" + Math.round(r.share * 100) + '%</td><td><a href="#/bank?tab=example&m=' + r.m + '">本法题</a></td></tr>';
      }).join("") + "</table>";
  }
  function learnBankHtml(s) {
    if (!s.items.length) return '<p class="meta">我的题库还是空的：上面添加一条谜题+解析，或在 AI 作答后点「✓ 这条对」收进来。</p>';
    return "<table><tr><th>谜面</th><th>谜目</th><th>谜底</th><th>方法</th><th>解析</th><th>来源</th><th></th></tr>" +
      s.items.map(function (x, i) {
        return "<tr><td><b>" + esc(x.face) + "</b></td><td>" + esc(x.cat || "") + "</td><td>" + esc(x.answer) +
          "</td><td>" + tags(x.methods || []) +
          '</td><td><span class="exp" hidden>' + esc(x.explain || "（无解析）") +
          '</span><button type="button" class="btn plain small reveal">看解析</button></td><td>' +
          esc(x.source || "") + '<div class="meta">' + esc(x.at || "") + "</div></td>" +
          '<td><button type="button" class="btn plain small editMine" data-i="' + i + '">编辑</button> ' +
          '<button type="button" class="btn plain small delMine" data-i="' + i + '">删除</button></td></tr>';
      }).join("") + "</table>";
  }
  function learnReflectHtml(s) {
    var list = s.reflections || [];
    if (!list.length) return '<p class="meta">暂无反思规律。AI 答错时点「✗ 答错了，告诉它正确答案」，' +
      "填正解与解析后模型会二次反思错因，总结的规律存这里，下次同类题自动注入（最多 3 条最相关）。</p>";
    return '<p class="meta">按来源模型标注，不同模型反思分开存；智能作答时只注入最相关的 2–3 条并去重，不堆长上下文。</p>' +
      "<table><tr><th>时间</th><th>模型</th><th>原题（错→对）</th><th>可复用规律</th><th>下次策略</th><th></th></tr>" +
      list.slice(0, 30).map(function (x, i) {
        return "<tr><td>" + esc(String(x.at || "").slice(0, 16).replace("T", " ")) + "</td><td>" +
          esc(x.modelKey || "") + "</td><td><b>" + esc(x.face) + "</b>" +
          '<div class="meta">' + esc(x.wrongAnswer || "") + " → " + esc(x.correctAnswer || "") + "</div></td><td>" +
          esc(x.rule || "") + "</td><td>" + esc(x.strategy || "") +
          '</td><td><button type="button" class="btn plain small delReflect" data-i="' + i + '">删除</button></td></tr>';
      }).join("") + "</table>";
  }
  function learnLogHtml(s) {
    if (!s.log.length) return '<p class="meta">暂无解题记录。AI 作答后点「✓ / ✗」会记在这里，用于复盘命中率与错误类型。</p>';
    var tagCount = {};
    s.log.forEach(function (x) { (x.tags || []).forEach(function (t) { tagCount[t] = (tagCount[t] || 0) + 1; }); });
    var topTags = Object.keys(tagCount).sort(function (a, b) { return tagCount[b] - tagCount[a]; }).slice(0, 5);
    return '<p class="meta">错误/存疑标签：' + (topTags.length
      ? topTags.map(function (t) { return esc(t) + " ×" + tagCount[t]; }).join("；") : "无") + "</p>" +
      "<table><tr><th>时间</th><th>谜面</th><th>谜底</th><th>判定</th><th>来源</th><th>标签</th></tr>" +
      s.log.slice(0, 20).map(function (x) {
        return "<tr><td>" + esc(String(x.at || "").slice(0, 16).replace("T", " ")) +
          "</td><td><b>" + esc(x.face) + "</b></td><td>" + esc(x.answer || "") +
          "</td><td>" + (x.verdict === "right" ? "✓ 对" : x.verdict === "wrong" ? "✗ 错" : "未判定") +
          "</td><td>" + esc(x.source || "") + "</td><td>" + esc((x.tags || []).join("；")) + "</td></tr>";
      }).join("") + "</table>";
  }
  function refresh() { viewLearn(); }
  function report(draft, res, extraNote) {
    var item = res.added[0];
    LEARN_FLASH = learnFlash("ok", "<b>已入库并学习</b>：谜面「" + esc(draft.face) + "」" +
      (draft.cat ? "谜目「" + esc(draft.cat) + "」" : "") + "谜底「" + esc(draft.answer) + "」<br>" +
      "识别方法：" + (item.methods.length ? tags(item.methods) + "（" +
        esc(item.methods.map(function (m) { return ((item.methodHow || {})[m] || [])[0] || ""; }).filter(Boolean).join("；")) + "）"
        : "未识别，先作相似例") +
      (extraNote ? "<br>" + extraNote : "") + learnStepsHtml(item) +
      "已计入当前策略：" + esc(learnModel().strategy) + "，下次解题即生效。");
    refresh();
  }
  document.getElementById("learnForm").onsubmit = function (e) {
    e.preventDefault();
    var draft = { face: document.getElementById("lfFace").value.trim(),
      cat: document.getElementById("lfCat").value.trim(),
      answer: document.getElementById("lfAns").value.trim(),
      explain: document.getElementById("lfExp").value.trim(),
      source: document.getElementById("lfSrc").value.trim() || "我的题库" };
    var v = validateLearnEntry(draft);
    var out = document.getElementById("learnOut");
    if (v.errors.length) { out.innerHTML = learnFlash("bad", "先修正：" + esc(v.errors.join("；"))); return; }
    if (LEARN_EDIT >= 0) {
      var upd = learnUpdate(LEARN_EDIT, draft); LEARN_EDIT = -1;
      if (!upd) { out.innerHTML = learnFlash("bad", "要编辑的条目已不存在。"); return; }
      report(draft, { added: [upd] }, "已更新原条目（不是新增）。" +
        (v.warnings.length ? "提示：" + esc(v.warnings.join("；")) : ""));
      return;
    }
    var res = learnAdd([draft], "manual");
    if (!res.added.length) { out.innerHTML = learnFlash("bad", esc(res.skipped.join("；"))); return; }
    report(draft, res, v.warnings.length ? "提示：" + esc(v.warnings.join("；")) : "");
  };
  document.getElementById("learnParseBtn").onclick = function () {
    var raw = document.getElementById("learnPaste").value.trim();
    var out = document.getElementById("learnOut");
    if (!raw) { out.innerHTML = learnFlash("bad", "先把谜题文本贴进来。"); return; }
    var draft = parseEntry(raw);
    if (!draft.face || !draft.answer) {
      /* AI 结果常只有谜底/谜法/解析、没写谜面：已识别的先填进上方表单，请用户补谜面确认，不乱填入库 */
      document.getElementById("lfFace").value = draft.faceGuess || "";
      document.getElementById("lfCat").value = draft.cat || "";
      document.getElementById("lfAns").value = draft.answer || "";
      document.getElementById("lfExp").value = draft.explain || "";
      out.innerHTML = learnFlash("bad", (!draft.face
        ? "识别到谜底「" + esc(draft.answer || "?") + "」和解析，但文本里<b>没写谜面</b>，已填进上方表单" +
          (draft.faceGuess ? "，谜面按解析分段推测为「" + esc(draft.faceGuess) + "」，请核对" : "，请补填谜面") +
          "后点「入库并学习」。"
        : "没识别出谜底，已填进上方表单，请补全后点「入库并学习」。"));
      document.getElementById("lfFace").focus();
      return;
    }
    var v = validateLearnEntry(draft);
    if (v.errors.length) { out.innerHTML = learnFlash("bad", "先修正：" + esc(v.errors.join("；"))); return; }
    var res = learnAdd([draft], "manual");
    if (!res.added.length) { out.innerHTML = learnFlash("bad", esc(res.skipped.join("；"))); return; }
    document.getElementById("lfFace").value = ""; document.getElementById("learnPaste").value = "";
    report(draft, res, "自动识别结果：谜面「" + esc(draft.face) + "」谜目「" + esc(draft.cat || "未给") + "」。" +
      (v.warnings.length ? "提示：" + esc(v.warnings.join("；")) : ""));
  };
  (function () {
    var ob = document.getElementById("learnOcrBtn"), of = document.getElementById("learnOcrFile");
    var os = document.getElementById("learnOcrStatus"), ta = document.getElementById("learnPaste");
    var preview = document.getElementById("learnOcrPreview");
    var removeBtn = document.getElementById("learnOcrRemove");
    if (!ob || !of || !ta) return;
    var busy = false, seq = 0;
    var defaultStatus = os ? os.textContent : "";
    function clearImage() {
      seq++; busy = false; ob.disabled = false;
      clearOcrPreview(preview);
      if (os) os.textContent = defaultStatus;
      of.value = "";
    }
    if (preview) preview._clearOcr = clearImage;
    if (removeBtn) removeBtn.onclick = clearImage;
    function handle(file) {
      if (!file || busy) return; var my = ++seq; busy = true; ob.disabled = true;
      if (preview) {
        var img = preview.querySelector("img");
        if (img) { if (img._url) URL.revokeObjectURL(img._url); img._url = URL.createObjectURL(file); img.src = img._url; }
        preview.hidden = false;
      }
      recognizeImage(file, function (t) { if (os && my === seq) os.textContent = t; }).then(function (r) {
        if (my !== seq) return; /* 已移除图片：迟到结果不填框 */
        ta.value = r.text;
        if (os) os.textContent = "识别完成（" + r.via + "），已填入文本框，核对后点「识别并入库」。";
      }).catch(function (err) {
        if (my !== seq) return;
        if (os) os.textContent = "识别失败：" + String((err && err.message) || err);
      }).then(function () { if (my === seq) { busy = false; ob.disabled = false; } });
    }
    ob.onclick = function () { of.click(); };
    of.onchange = function () { handle(of.files && of.files[0]); of.value = ""; };
    ta.addEventListener("dragover", function (e) { e.preventDefault(); ta.classList.add("dragover"); });
    ta.addEventListener("dragleave", function () { ta.classList.remove("dragover"); });
    ta.addEventListener("drop", function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f && /^image\//.test(f.type || "")) { e.preventDefault(); ta.classList.remove("dragover"); handle(f); }
    });
    ta.addEventListener("paste", function (e) {
      var items = (e.clipboardData && e.clipboardData.items) || [];
      for (var i = 0; i < items.length; i++)
        if (items[i].type && items[i].type.indexOf("image/") === 0) { e.preventDefault(); handle(items[i].getAsFile()); return; }
    });
  })();
  bindOcrMini(document.getElementById("learnForm"), function (text) {
    var d = parseEntry(text), filled = [];
    if (d.face) { document.getElementById("lfFace").value = d.face; filled.push("谜面"); }
    if (d.cat) { document.getElementById("lfCat").value = d.cat; filled.push("谜目"); }
    if (d.answer) { document.getElementById("lfAns").value = d.answer; filled.push("谜底"); }
    if (d.explain) { document.getElementById("lfExp").value = d.explain; filled.push("解析"); }
    if (d.source) { document.getElementById("lfSrc").value = d.source; filled.push("来源"); }
    if (!filled.length) {
      var one = String(text || "").replace(/\s*\n\s*/g, " ").trim();
      if (one && one.length <= 60) { document.getElementById("lfFace").value = one; filled.push("谜面"); }
    }
    return filled.length ? "已填入：" + filled.join("、") + "，请核对后入库。"
      : "没拆出谜面/谜底，识别文字请改用下方粘贴区核对。";
  }, ["lfFace", "lfCat", "lfAns", "lfExp", "lfSrc"].map(function (id) { return document.getElementById(id); }));
  document.getElementById("learnImportBtn").onclick = function () { document.getElementById("learnFile").click(); };
  document.getElementById("learnFile").onchange = function () {
    var f = this.files && this.files[0];
    if (!f) return;
    var r = new FileReader();
    r.onload = function () {
      var pack;
      try { pack = JSON.parse(String(r.result)); }
      catch (err) { document.getElementById("learnOut").innerHTML = learnFlash("bad", "JSON 解析失败：" + esc(err.message)); return; }
      var items = Array.isArray(pack) ? pack : (pack.items || []);
      if (!items.length) { document.getElementById("learnOut").innerHTML = learnFlash("bad", "文件里没有 items 数组。"); return; }
      var res = learnAdd(items, "import");
      LEARN_FLASH = learnFlash("ok", "经验包导入：新增 " + res.added.length + " 条" +
        (res.skipped.length ? "，跳过 " + res.skipped.length + " 条（" + esc(res.skipped.slice(0, 3).join("；")) + "）" : "") +
        "。当前策略 " + esc(learnModel().strategy) + "。要全站共享请并入 corpus 后重建。");
      refresh();
    };
    r.readAsText(f);
  };
  document.getElementById("learnExport").onclick = function () {
    var pack = learnPack();
    downloadJson(pack, "dengmi-learning-pack.json");
    LEARN_FLASH = learnFlash("ok", "已导出经验包 " + pack.items.length + " 条。把它并入 <code>learn/corpus.json</code> 的 items，" +
      "运行 <code>python3 build_learning.py</code>，再升 SW 缓存版本，即完成一次「升级」。");
    refresh();
  };
  /* ---- 个人备份：导出 / 文件恢复 / 粘贴恢复（含合并、覆盖两种模式） ---- */
  document.getElementById("learnBackupExport").onclick = function () {
    var b = learnBackup();
    downloadJson(b, "dengmi-learn-backup-" + new Date().toISOString().slice(0, 10) + ".json");
    LEARN_FLASH = learnFlash("ok", "已导出个人备份：题库 " + b.items.length + " 条、解题记录 " +
      b.log.length + " 条、学习开关。换设备时用「恢复备份文件 / 粘贴备份文本」导入即可。");
    refresh();
  };
  document.getElementById("learnRestorePick").onclick = function () {
    document.getElementById("learnRestoreFile").click();
  };
  document.getElementById("learnRestoreFile").onchange = function () {
    var f = this.files && this.files[0];
    if (!f) return;
    var r = new FileReader();
    r.onload = function () { showRestore(String(r.result)); };
    r.readAsText(f);
  };
  document.getElementById("learnBackupPasteBtn").onclick = function () {
    var box = document.getElementById("learnBackupPaste");
    box.hidden = !box.hidden;
  };
  document.getElementById("learnBackupPreviewBtn").onclick = function () {
    showRestore(document.getElementById("learnBackupText").value.trim());
  };
  function showRestore(raw) {
    var box = document.getElementById("learnRestoreBox");
    if (!raw) { box.innerHTML = learnFlash("bad", "先把备份 JSON 贴进来，或选择备份文件。"); return; }
    var payload, preview;
    try {
      payload = learnRestorePayload(raw);
      preview = learnBackupPreview(payload);
    } catch (err) {
      box.innerHTML = learnFlash("bad", "备份解析失败：" + esc(err.message));
      return;
    }
    if (!preview.total && !preview.log) {
      box.innerHTML = learnFlash("bad", "这份备份里既没有条目也没有解题记录。");
      return;
    }
    box.innerHTML = '<div class="notice">可恢复：条目 ' + preview.total + " 条（新增 <b>" + preview.added +
      "</b>、冲突 <b>" + preview.conflict + "</b>、相同 " + preview.same + "），解题记录 " + preview.log + " 条" +
      (typeof preview.enabled === "boolean" ? "，学习开关 " + (preview.enabled ? "开" : "关") : "") + "。</div>" +
      (preview.conflicts.length ? "<table><tr><th>冲突谜面</th><th>本机谜底</th><th>备份谜底</th></tr>" +
        preview.conflicts.map(function (c) {
          return "<tr><td>" + esc(c.face) + "</td><td>" + esc(c.from) + "</td><td>" + esc(c.to) + "</td></tr>";
        }).join("") + "</table>" : "") +
      '<label class="meta"><input type="radio" id="restoreModeMerge" name="restoreMode" value="merge" checked> ' +
      "合并：保留本机独有条目，同面同目以备份为准</label><br>" +
      '<label class="meta"><input type="radio" id="restoreModeReplace" name="restoreMode" value="replace"> ' +
      "覆盖：清空本机题库与解题记录后写入备份</label>" +
      '<div class="btnrow"><button class="btn" type="button" id="learnRestoreGo">确认恢复</button></div>';
    var payloadJson = JSON.stringify(payload);
    document.getElementById("learnRestoreGo").onclick = function () {
      var mode = document.getElementById("restoreModeReplace").checked ? "replace" : "merge";
      var res = learnRestore(payloadJson, mode);
      LEARN_FLASH = learnFlash("ok", "恢复完成（" + (mode === "merge" ? "合并" : "覆盖") + "）：本机题库 " +
        res.items + " 条、解题记录 " + res.log + " 条、学习开关" + (res.enabled ? "开" : "关") +
        "。已重算策略：" + esc(learnModel().strategy) + "；解题会立即使用新经验。");
      refresh();
    };
  }
  document.getElementById("learnToggle").onchange = function () {
    var s = learnLocal(); s.enabled = this.checked; learnSaveLocal(s);
    LEARN_FLASH = learnFlash("info", s.enabled ? "已启用经验学习。" : "已暂停经验学习：解题只用知识库与题库。");
    refresh();
  };
  document.getElementById("clearMine").onclick = function () {
    var s = learnLocal(); s.items = []; learnSaveLocal(s);
    LEARN_FLASH = learnFlash("info", "已清空我的题库（收藏与解题记录不影响）。");
    refresh();
  };
  document.getElementById("clearLog").onclick = function () {
    var s = learnLocal(); s.log = []; learnSaveLocal(s);
    LEARN_FLASH = learnFlash("info", "已清空解题记录。");
    refresh();
  };
  app.querySelectorAll(".delMine").forEach(function (b) {
    b.onclick = function () {
      var s = learnLocal(); s.items.splice(+b.getAttribute("data-i"), 1); learnSaveLocal(s);
      LEARN_FLASH = learnFlash("info", "已删除该条，策略已重算。");
      refresh();
    };
  });
  app.querySelectorAll(".delReflect").forEach(function (b) {
    b.onclick = function () {
      var s2 = learnLocal(); s2.reflections.splice(+b.getAttribute("data-i"), 1);
      learnSaveLocal(s2); refresh();
    };
  });
  app.querySelectorAll(".editMine").forEach(function (b) {
    b.onclick = function () {
      var s = learnLocal(), x = s.items[+b.getAttribute("data-i")];
      if (!x) return;
      LEARN_EDIT = +b.getAttribute("data-i");
      document.getElementById("lfFace").value = x.face || "";
      document.getElementById("lfCat").value = x.cat || "";
      document.getElementById("lfAns").value = x.answer || "";
      document.getElementById("lfExp").value = x.explain || "";
      document.getElementById("lfSrc").value = x.source || "";
      document.getElementById("learnOut").innerHTML = learnFlash("info",
        "正在编辑「" + esc(x.face) + "」：改好上方表单后点「入库并学习」即更新原条目。");
      document.getElementById("lfFace").focus();
      window.scrollTo(0, 0);
    };
  });
  bindReveal(app);
  /* 回放自评：用经验库自身做考题，留一法避免自证 */
  loadExtra().then(function (extra) {
    var acc = replayAccuracy(model, extra);
    var box = document.getElementById("replayBox");
    if (!box) return;
    box.innerHTML = '<p class="meta">样本内留一法回放（n=' + acc.n + '）：方法推荐 <b>top1 ' +
      acc.top1 + '%</b>（标注首法 ' + acc.top1Primary + '%）、<b>top3 ' + acc.top3 +
      '%</b> 命中标注方法。这是回归指标（看策略改动是否退化），不是留出测试；' +
      '泛化评估用仓库里的 <code>node eval_learning.mjs</code>（5 折留出 + 同源排除）。</p>' +
      (acc.fails.length ? "<table><tr><th>回放未命中</th><th>应推荐</th><th>实际 top3</th></tr>" +
        acc.fails.map(function (x) {
          return "<tr><td>" + esc(x.face) + "</td><td>" + esc(x.expect) + "</td><td>" + esc(x.got) + "</td></tr>";
        }).join("") + "</table>" : '<p class="meta">全部回放命中，当前规律与推荐逻辑自洽。</p>') +
      '<p class="meta">命中率低时，多半是同类解析太少或解析没写清操作；补样本后重算即可（这就是「自我迭代」的度量）。</p>';
  }).catch(function () {
    var box = document.getElementById("replayBox");
    if (box) box.innerHTML = '<p class="meta">回放自评需要加载对应表数据，当前网络不可用，稍后重试。</p>';
  });
}

/* ================= 大模型设置（BYOK，辅助功能） ================= */
var PROVIDERS = [
  { id: "openrouter", name: "OpenRouter（免费模型）", free: true, baseUrl: "https://openrouter.ai/api/v1", model: "z-ai/glm-5.3:free", cors: false, note: "免费：模型名带 :free 后缀才免费，20 次/分、50 次/天；邮箱注册、不绑卡；免费清单常轮换且单个模型常被上游限流（429），限流时在高级选项换其他 :free 模型；默认代理模式" },
  { id: "gemini", name: "Google AI Studio（Gemini 免费）", free: true, baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-3.8-flash", cors: false, note: "免费：AI Studio 路线（不是企业版 Vertex，不绑卡），Gemini Flash 系列有免费额度，限额以 AI Studio 内显示为准，免费层内容可能用于改进产品；需能访问 Google 的网络；默认代理模式" },
  { id: "groq", name: "Groq（免费·快）", free: true, baseUrl: "https://api.groq.com/openai/v1", model: "qwen/qwen3.8-27b", cors: false, note: "免费：约 30 次/分、1000 次/天（以控制台为准），速度极快；邮箱注册、不绑卡；默认代理模式" },
  { id: "glm", name: "智谱 GLM（国内 BigModel·免费）", free: true, baseUrl: "https://open.bigmodel.cn/api/paas/v4", model: "glm-4.7-flash", cors: true, note: "免费：GLM-4.7-Flash 等 Flash 模型免费（低并发），手机号注册、不绑卡；与 Z.AI 国际站是两个平台、Key 不通用" },
  { id: "zai", name: "智谱 Z.AI（国际站·免费）", free: true, baseUrl: "https://api.z.ai/api/paas/v4", model: "glm-4.7-flash", cors: false, note: "免费：glm-4.7-flash/4.5-flash 免费，约 1000 次/天；邮箱注册、不绑卡；默认代理模式" },
  { id: "siliconflow", name: "硅基流动 SiliconFlow（免费）", free: true, baseUrl: "https://api.siliconflow.cn/v1", model: "Qwen/Qwen3-8B", cors: false, note: "免费：国内站有 $0 免费小模型（如 Qwen3-8B，质量有限）；手机号注册、不绑卡；默认代理模式" },
  { id: "modelscope", name: "魔搭 ModelScope（免费）", free: true, baseUrl: "https://api-inference.modelscope.cn/v1", model: "ZhipuAI/GLM-4.7-Flash", cors: false, note: "免费：约 2000 次/天、单模型 500 次/天（魔力值计量）；阿里云账号实名/手机号注册、不绑卡；默认代理模式" },
  { id: "mclaw", name: "移动云 MClaw", free: true, baseUrl: "https://ai.yun.139.com/api/llm/102001/v1", model: "huoshan_glm_5_3", cors: false, note: "非官方接口，Key 以移动云盘为准；直连跨域，默认代理模式；模型名可在高级选项改" },
  { id: "deepseek", name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat", cors: true, note: "按量付费（新用户常有赠送额度，以平台为准）；支持浏览器直连" },
  { id: "qwen", name: "通义千问（阿里云百炼）", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen-plus", cors: false, note: "按量付费（新用户常有免费额度，以平台为准）；建议走代理模式" },
  { id: "kimi", name: "月之暗面 Kimi", baseUrl: "https://api.moonshot.cn/v1", model: "kimi-k3", cors: false, note: "按量付费、无免费层（新用户赠送额度以平台为准）；模型名以 platform.kimi.com 模型列表为准，可在高级选项改；默认代理模式" },
  { id: "cerebras", name: "Cerebras（极快·需绑卡试用）", baseUrl: "https://api.cerebras.ai/v1", model: "gpt-oss-120b", cors: false, note: "无永久免费层：新账号绑支付方式后送 $5 试用金（30 天过期），不想绑卡请跳过；速度极快；默认代理模式" },
  { id: "spark", name: "讯飞星火", baseUrl: "https://spark-api-open.xf-yun.com/v1", model: "generalv3.5", cors: false, note: "模型名以讯飞控制台为准，可在高级选项改；建议走代理" },
  { id: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", cors: true, note: "按量付费；需能访问 OpenAI 的网络" },
  { id: "custom", name: "自定义（OpenAI 兼容接口）", baseUrl: "", model: "", cors: false, note: "在高级选项填任意兼容 /chat/completions 的服务地址和模型名" }
];
/* Key 前缀自动识别渠道（粘贴 Key 时自动切预设，地址/模型/模式自动填好） */
var KEY_PREFIX = [
  [/^sk-or-/, "openrouter"], [/^AIza/, "gemini"], [/^gsk_/, "groq"], [/^csk-/, "cerebras"]
];
function detectProviderByKey(key) {
  for (var i = 0; i < KEY_PREFIX.length; i++)
    if (KEY_PREFIX[i][0].test(key || "")) return KEY_PREFIX[i][1];
  return "";
}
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
  return cur || { provider: PROVIDERS[0].id, baseUrl: PROVIDERS[0].baseUrl, model: PROVIDERS[0].model, key: "", mode: PROVIDERS[0].cors ? "direct" : "proxy" };
}
/* 测试/调用失败分类提示 */

/* 模型输出 JSON 容错提取：剥思考标签/markdown围栏，平衡括号找对象，修尾逗号/单引号/中文引号 */
function extractJSON(txt) {
  if (!txt) return null;
  var t = String(txt);
  var cands = [];
  var fenceRe = /```(?:json)?\s*([\s\S]*?)```/gi, fm;
  while ((fm = fenceRe.exec(t))) cands.push(fm[1]);
  /* think 内可能藏完整 JSON，不再整段丢弃，作为候选；正文在前优先 */
  cands.push(t.replace(/<\/?think(?:ing)?>/gi, "\n"));
  var fallback = null; /* v2.10.1 出谜修复：只有 answer 的残缺对象先留作兜底，继续找 face+answer 齐全的 */
  for (var ci = 0; ci < cands.length; ci++) {
    var c = cands[ci], start = c.indexOf("{");
    while (start >= 0) {
      var depth = 0, inStr = false, escCh = false, end = -1, stack = [];
      for (var i = start; i < c.length; i++) {
        var ch = c[i];
        if (inStr) {
          if (escCh) escCh = false;
          else if (ch === "\\") escCh = true;
          else if (ch === '"') inStr = false;
        } else if (ch === '"') inStr = true;
        else if (ch === "{" || ch === "[") { depth++; stack.push(ch); }
        else if (ch === "}" || ch === "]") { depth--; stack.pop(); if (depth === 0) { end = i; break; } }
      }
      var raw = end >= 0 ? c.slice(start, end + 1) : c.slice(start);
      var repaired = raw;
      if (end < 0) { /* 截断修复：补未闭合字符串与括号 */
        if (inStr) repaired += '"';
        repaired = repaired.replace(/,\s*$/, "");
        for (var si = stack.length - 1; si >= 0; si--) repaired += stack[si] === "{" ? "}" : "]";
      }
      var tries = [raw, repaired,
        repaired.replace(/,\s*([}\]])/g, "$1"),
        repaired.replace(/,\s*([}\]])/g, "$1").replace(/[\u201c\u201d]/g, '"').replace(/'/g, '"')];
      for (var ti = 0; ti < tries.length; ti++) {
        try { var v = JSON.parse(tries[ti]);
          if (v && typeof v === "object") {
            var hasFace = v.face || v["谜面"] || v.riddle || v.question || v.clue || v["题面"];
            var hasAns = v.answer || v["谜底"];
            if (hasFace && hasAns) return v; /* 齐全优先 */
            if ((hasAns || hasFace || v.errorPoint || v.rule || v.keyInsight || v.derivedExplain) && !fallback) fallback = v;
          } } catch (e) {}
      }
      if (end < 0) break;
      start = c.indexOf("{", start + 1);
    }
  }
  return fallback;
}
/* AI出谜结果归一（v2.10.1）：字段别名全兼容，谜面不再因字段名不同被丢 */
function normalizeGenerated(r) {
  if (!r || typeof r !== "object") return { face: "", category: "", answer: "", explain: "" };
  var src = (r.riddle && typeof r.riddle === "object") ? r.riddle : r;
  function pick(keys) { for (var i = 0; i < keys.length; i++) { var v = src[keys[i]]; if (typeof v === "string" && v.trim()) return v.trim(); } return ""; }
  return {
    face: pick(["face", "谜面", "riddle", "question", "clue", "题面", "prompt", "text"]),
    category: pick(["category", "谜目", "cat", "type"]),
    answer: pick(["answer", "谜底", "底"]),
    explain: pick(["explain", "解析", "扣合说明", "扣合", "说明", "explanation"])
  };
}
/* 出谜降级打捞：非 JSON 原文里同时救谜面+谜底（旧 salvageAnswer 只救谜底，出谜必缺面） */
function salvageGenerated(txt) {
  var t = String(txt || ""), m;
  var face = "", answer = "";
  if ((m = t.match(/"(?:face|谜面|riddle|question|clue|题面)"\s*:\s*"([^"]{2,60})"/))) face = m[1];
  else if ((m = t.match(/(?:谜面|题面)\s*[:：]\s*[「『“"]?([^\n」』”"]{2,60})/))) face = m[1].trim();
  if ((m = t.match(/"(?:answer|谜底)"\s*:\s*"([^"]{1,12})"/))) answer = m[1];
  else if ((m = t.match(/谜底\s*(?:是|为)?\s*[:：]?\s*[「『“"]([^」』”"\s，。；]{1,12})[」』”"]/))) answer = m[1];
  else if ((m = t.match(/谜底\s*(?:是|为|[:：])\s*([一-鿿]{1,8})(?=[，。；\s]|$)/))) answer = m[1];
  if (!face && !answer) return null;
  return { face: face, category: "", answer: answer, explain: "", _salvaged: true };
}
/* steps 归一：兼容别名字段/字符串解析，过滤空步 */
function normSteps(r) {
  if (!r || typeof r !== "object") return [];
  var raw = r.steps || r.analysisSteps || r["步骤"] || r["扣合步骤"] || r["逐段扣合"];
  var steps = [];
  if (Array.isArray(raw)) steps = raw.map(function (st) {
    if (typeof st === "string") return { segment: "", operation: "", detail: st, result: "" };
    st = st || {};
    return { segment: st.segment || st["分段"] || st["原文片段"] || "",
      operation: st.operation || st["操作"] || "",
      detail: st.detail || st["说明"] || st["扣合"] || "",
      result: st.result || st["结果"] || st["部件"] || "" };
  });
  else if (typeof raw === "string" && raw.trim()) steps = extractSteps(raw);
  steps = steps.filter(function (st) {
    return (st.segment || st.operation || st.detail || st.result);
  });
  if (!steps.length && r.explain && !/未按 JSON|打捞的候选/.test(r.explain)) {
    steps = extractSteps(r.explain).filter(function (st) { return st.operation || /→/.test(st.detail); });
  }
  return steps.slice(0, 10);
}
function normReassembly(r) {
  if (!r || typeof r !== "object") return "";
  var v = r.reassembly || r["重组验证"] || r["重组"] || r["拼回谜底"] || "";
  return (typeof v === "string" && v.trim() && v.trim() !== "未给出") ? v.trim() : "";
}
/* 从非 JSON 原文打捞解析片段组装 steps：截断 JSON 字段 / 箭头链 / 解析句 */
function salvageSteps(txt) {
  var t = String(txt || "");
  var steps = [], m;
  var fieldRe = /"(?:segment|分段|原文片段)"\s*:\s*"([^"]{1,40})"(?:\s*,\s*"(?:operation|操作)"\s*:\s*"([^"]{0,40})")?(?:\s*,\s*"(?:detail|说明|扣合)"\s*:\s*"([^"]{0,120})")?(?:\s*,\s*"(?:result|结果|部件)"\s*:\s*"([^"]{0,40})")?/g;
  while ((m = fieldRe.exec(t)) && steps.length < 10)
    steps.push({ segment: m[1] || "", operation: m[2] || "", detail: m[3] || "", result: m[4] || "" });
  if (steps.length) return steps;
  t.split(/[\n；;]+/).forEach(function (ln) {
    if (steps.length >= 10) return;
    var line = ln.trim().replace(/^[-*①②③④⑤⑥⑦⑧⑨\d.、\s]+/, "");
    if (line.indexOf("→") >= 0 && line.length <= 160) {
      var parts = line.split("→").map(function (x) { return x.trim(); }).filter(Boolean);
      if (parts.length >= 2)
        steps.push({ segment: parts[0].replace(/^[「『“"']|[」』”"']$/g, ""),
          operation: parts.length > 2 ? parts[1] : "",
          detail: line, result: parts[parts.length - 1] });
    }
  });
  if (steps.length) return steps;
  var em = t.match(/(?:解析|扣合|explain)\s*[:：]\s*"?([\s\S]{4,400}?)(?:"\s*[,}]|谜底|answer|$)/i);
  if (em) return extractSteps(em[1]).filter(function (st) { return st.operation; });
  return [];
}
function salvageReassembly(txt) {
  var t = String(txt || ""), m;
  if ((m = t.match(/"(?:reassembly|重组验证|重组)"\s*:\s*"([^"]{2,160})"/))) return m[1];
  if ((m = t.match(/(?:重组验证|重组|拼回谜底)\s*[:：]\s*([^\n；;]{2,160})/))) return m[1].trim();
  return "";
}
/* 降级打捞：非 JSON 英文推理/截断文本里救回候选谜底+解析片段，标存疑展示而非整题失败 */
function salvageAnswer(txt) {
  var t = String(txt || "");
  if (!t.trim()) return null;
  var pats = [
    /"answer"\s*:\s*"([^"]{1,12})"/,
    /'answer'\s*:\s*'([^']{1,12})'/,
    /谜底\s*(?:是|为)?\s*[:：]?\s*[「『“"]([^」』”"\s，。；]{1,12})[」』”"]/,
    /谜底\s*(?:是|为)\s*([一-鿿]{1,8})(?=[，。；\s]|$)/,
    /(?:final answer|the answer is|answer)\s*[:：]?\s*[「『“"']?([一-鿿]{1,8})[」』”"']?/i,
    /\\boxed\{([一-鿿]{1,8})\}/,
    /(?:候选|暂猜|猜测)\s*[:：]?\s*[「『“"]([^」』”"\s，。；]{1,12})[」』”"]/
  ];
  for (var i = 0; i < pats.length; i++) {
    var m = t.match(pats[i]);
    if (m && m[1] && !/谜底|暂猜|或/.test(m[1])) {
      var steps = salvageSteps(t), reasm = salvageReassembly(t);
      return { answer: m[1].trim(), confidence: "存疑", riddleType: "未给出", grid: null,
        methods: [], steps: steps, reassembly: reasm || "未给出",
        explain: steps.length
          ? steps.map(function (st) { return st.detail || (st.segment + "→" + st.operation + "→" + st.result); }).join("；")
          : "模型未按 JSON 输出，以下为从模型原文打捞的候选谜底，未经结构化解析。",
        notes: "解析降级：候选谜底" + (steps.length ? "与解析片段" : "") +
          "打捞自模型原文，扣合未经核验。原文摘要：" + t.replace(/\s+/g, " ").trim().slice(0, 300),
        _salvaged: true };
    }
  }
  return null;
}
/* 结果完整性：steps 非空且有重组验证才算解析完整 */
function solveComplete(r) {
  return !!(r && normSteps(r).length && normReassembly(r));
}
function normalizeSolve(r) {
  if (!r || typeof r !== "object") return r;
  /* v2.10.0 思考碎片过滤：detail 里问号密集的是推理自言自语漏进 steps，不当解析展示 */
  r.steps = normSteps(r).filter(function (st) {
    return ((String(st.detail || "").match(/[?？]/g) || []).length < 3);
  });
  var reasm = normReassembly(r);
  if (reasm) r.reassembly = reasm;
  return r;
}

/* ================= 思考记录 / 复盘（v2.9.3） =================
   每次智能作答/AI出谜的完整思考过程只存本机 localStorage（dengmi_think_log），不上传。
   按「渠道 / 模型」分类：复盘页可按模型筛选分组，导出 MD 按模型分章或拆文件，
   不同模型思考方式不同，迭代对症下药、不混在一起。最近 100 条，超长截断并标注。 */
var THINK_KEY = "dengmi_think_log", THINK_MAX = 100, THINK_REASON_CAP = 40000, THINK_ANSWER_CAP = 12000;
function thinkLoad() { var l = store(THINK_KEY); return Array.isArray(l) ? l : []; }
function thinkSaveList(list) {
  list = list.slice(0, THINK_MAX);
  while (list.length) {
    try { localStorage.setItem(THINK_KEY, JSON.stringify(list)); return list; }
    catch (e) { list.pop(); } /* 存储爆了就从最旧的丢 */
  }
  try { localStorage.removeItem(THINK_KEY); } catch (e) {}
  return list;
}
function thinkModelKey(provider, model) {
  return (providerName(provider) || provider || "未知渠道") + " / " + (model || "未知模型");
}
function thinkPromptChars(messages) {
  return (messages || []).reduce(function (n, m) { return n + String((m && m.content) || "").length; }, 0);
}
function thinkBegin(cfg, messages, meta) {
  return { startedAt: Date.now(), kind: meta.kind || "AI调用",
    face: meta.face || "", cat: meta.cat || "", hint: meta.hint || "",
    correctAnswer: meta.correctAnswer || "", wrongAnswer: meta.wrongAnswer || "",
    initProvider: cfg.provider || "", initModel: cfg.model || "",
    promptChars: thinkPromptChars(messages), parts: [] };
}
/* 低层调用成功一次记一段（重试/补解析/限流切换都会多段，合并进同一条记录） */
function thinkNote(ctx, cfg, messages, content, reasoning, durationMs, mode) {
  if (!ctx) return;
  ctx.parts.push({ provider: cfg.provider || "", model: cfg.model || "", mode: mode || "",
    durationMs: Math.round(durationMs || 0), promptChars: thinkPromptChars(messages),
    content: String(content || ""), reasoning: String(reasoning || "") });
}
function thinkCap(text, cap) {
  text = String(text || "");
  if (text.length <= cap) return { text: text, truncated: false };
  var head = Math.floor(cap * 0.75), tail = cap - head;
  return { text: text.slice(0, head) + "\n\n……（思考过长，中间截断 " +
    (text.length - cap) + " 字，保留开头与结尾）……\n\n" + text.slice(-tail), truncated: true };
}
function thinkFinish(ctx, result, err) {
  if (!ctx) return null;
  var last = ctx.parts[ctx.parts.length - 1] || {};
  var provider = last.provider || ctx.initProvider, model = last.model || ctx.initModel;
  var reasoning = ctx.parts.map(function (pt, i) {
    if (!pt.reasoning) return "";
    return (ctx.parts.length > 1 ? "【第" + (i + 1) + "次调用思考 · " +
      thinkModelKey(pt.provider, pt.model) + "】\n" : "") + pt.reasoning;
  }).filter(Boolean).join("\n\n");
  var capped = thinkCap(reasoning, THINK_REASON_CAP);
  var answer = err ? "" : (typeof result === "string" ? result : JSON.stringify(result, null, 2));
  var ansCapped = thinkCap(answer, THINK_ANSWER_CAP);
  var rec = { id: "t" + Date.now() + Math.floor(Math.random() * 1000),
    at: new Date(ctx.startedAt).toISOString(), kind: ctx.kind,
    provider: provider, providerName: providerName(provider), model: model,
    modelKey: thinkModelKey(provider, model),
    face: ctx.face, cat: ctx.cat, hint: ctx.hint,
    correctAnswer: ctx.correctAnswer || "", wrongAnswer: ctx.wrongAnswer || "",
    promptChars: ctx.promptChars,
    totalPromptChars: ctx.parts.reduce(function (n, pt) { return n + pt.promptChars; }, 0) || ctx.promptChars,
    durationMs: Date.now() - ctx.startedAt,
    reasoning: capped.text, reasoningChars: reasoning.length, truncated: capped.truncated,
    answer: ansCapped.text, answerTruncated: ansCapped.truncated,
    error: err ? String((err && err.message) || err) : "",
    calls: ctx.parts.map(function (pt) { return { provider: pt.provider, model: pt.model,
      modelKey: thinkModelKey(pt.provider, pt.model), mode: pt.mode, durationMs: pt.durationMs,
      promptChars: pt.promptChars, reasoningChars: pt.reasoning.length, contentChars: pt.content.length }; }) };
  var list = thinkLoad(); list.unshift(rec); thinkSaveList(list);
  return rec;
}
function thinkFence(text) {
  var runs = String(text || "").match(/`+/g) || [], max = 2;
  runs.forEach(function (r) { max = Math.max(max, r.length); });
  return "`".repeat(max + 1);
}
function thinkTime(at) {
  var d = new Date(at);
  function z(n) { return (n < 10 ? "0" : "") + n; }
  return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()) + " " +
    z(d.getHours()) + ":" + z(d.getMinutes()) + ":" + z(d.getSeconds());
}
function thinkRecordMD(rec) {
  var rf = thinkFence(rec.reasoning), af = thinkFence(rec.answer);
  var lines = ["## " + thinkTime(rec.at) + " · " + rec.kind + " · " + (rec.face || "（无谜面）"), "",
    "### 题目信息", "",
    "- **模型分类**：" + rec.modelKey,
    "- **渠道**：" + (rec.providerName || rec.provider || "未知") + "（" + (rec.provider || "") + "）",
    "- **模型**：" + (rec.model || "未知"),
    "- **谜面**：" + (rec.face || "（无）"),
    "- **谜目**：" + (rec.cat || "（未给出）"),
    "- **提示**：" + (rec.hint || "（无）"),
    "- **Prompt 字符数**：首次 " + rec.promptChars + " 字" +
      (rec.totalPromptChars !== rec.promptChars ? "，含重试/补解析共 " + rec.totalPromptChars + " 字" : ""),
    "- **耗时**：" + (rec.durationMs / 1000).toFixed(1) + " 秒",
    "- **调用次数**：" + (rec.calls ? rec.calls.length : 0) +
      (rec.calls && rec.calls.length > 1 ? "（" + rec.calls.map(function (c) {
        return c.modelKey + " " + (c.durationMs / 1000).toFixed(1) + "s"; }).join("；") + "）" : ""),
    "- **思考字数**：" + rec.reasoningChars + " 字" + (rec.truncated ? "（过长已截断保存，保留开头与结尾）" : ""),
    "- **它答**：" + (thinkAnswerInfo(rec).modelAns || "（无）"),
    "- **正解**：" + (thinkAnswerInfo(rec).correctAns || "（未记录）"),
    "- **对错**：" + ({ right: "✓ 答对", wrong: "✗ 答错", pending: "待反思（未核对）",
      failed: "调用失败", unknown: "未知" }[thinkAnswerInfo(rec).verdict] || "未知"),
    "- **反思状态**：" + (rec.reflectedAt ? "已补正解反思（" + thinkTime(rec.reflectedAt) +
        "，正解「" + (rec.correctAnswer || "") + "」" +
        (rec.doubt ? "，疑点：" + rec.doubt : "") + "）"
        : (thinkIsPending(rec) ? "待反思" : "—")),
    "", "### 答案与解析", "",
    thinkAnswerInfo(rec).correctExplain ? thinkAnswerInfo(rec).correctExplain : "（无正解解析）",
    "", "### 思考过程", ""];
  if (rec.reasoning) lines.push(rf, rec.reasoning, rf);
  else lines.push("（本次渠道/模型未返回思考过程：可能是非推理模型、思考被抑制参数关闭，或思考只在正文里。）");
  lines.push("", "### 最终答案", "");
  if (rec.error) lines.push("**调用失败**：" + rec.error);
  else if (rec.answer) lines.push(af + "json", rec.answer, af);
  else lines.push("（无）");
  if (rec.answerTruncated) lines.push("", "（最终答案过长已截断保存。）");
  lines.push("", "---", "");
  return lines.join("\n");
}
/* 按模型分组（保持记录时间倒序，组内倒序） */
function thinkGroupByModel(list) {
  var groups = [], byKey = {};
  list.forEach(function (rec) {
    var k = rec.modelKey || thinkModelKey(rec.provider, rec.model);
    if (!byKey[k]) { byKey[k] = { modelKey: k, records: [] }; groups.push(byKey[k]); }
    byKey[k].records.push(rec);
  });
  return groups;
}
/* 全部导出：一个 MD 内按模型分章，一级标题=模型分类 */
function thinkAllMD(list) {
  var groups = thinkGroupByModel(list);
  var out = ["思考复盘导出（按模型分类，共 " + list.length + " 条、" + groups.length +
    " 个模型；导出于 " + thinkTime(new Date().toISOString()) + "，记录只存本机浏览器）", ""];
  groups.forEach(function (g) {
    out.push("# " + g.modelKey, "", "共 " + g.records.length + " 条。", "");
    g.records.forEach(function (rec) { out.push(thinkRecordMD(rec)); });
  });
  return out.join("\n");
}
function thinkOneModelMD(group) {
  return ["思考复盘导出（单模型，共 " + group.records.length + " 条；导出于 " +
    thinkTime(new Date().toISOString()) + "）", "", "# " + group.modelKey, ""]
    .concat(group.records.map(thinkRecordMD)).join("\n");
}
function thinkFileName(modelKey, suffix) {
  var d = new Date();
  function z(n) { return (n < 10 ? "0" : "") + n; }
  var safe = String(modelKey || "全部模型").replace(/[^\w\u4e00-\u9fa5.-]+/g, "-").replace(/^-+|-+$/g, "");
  return "思考" + (suffix || "复盘") + "-" + safe + "-" + d.getFullYear() + z(d.getMonth() + 1) +
    z(d.getDate()) + "-" + z(d.getHours()) + z(d.getMinutes()) + ".md";
}
function downloadMD(name, text) {
  var blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
  var a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
}
function copyText(text, btn) {
  function done() { if (btn) { var t = btn.textContent; btn.textContent = "已复制 ✓";
    setTimeout(function () { btn.textContent = t; }, 1500); } }
  if (navigator.clipboard && navigator.clipboard.writeText)
    navigator.clipboard.writeText(text).then(done, function () { fallback(); });
  else fallback();
  function fallback() {
    var ta = document.createElement("textarea"); ta.value = text;
    ta.style.position = "fixed"; ta.style.opacity = "0"; document.body.appendChild(ta);
    ta.select(); try { document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(ta); done();
  }
}
function viewThink(qs) {
  setTitle("思考复盘"); navOn("think");
  var list = thinkLoad(), groups = thinkGroupByModel(list);
  var filter = (qs && qs.get("model")) || "";
  var shown = filter ? list.filter(function (r) { return r.modelKey === filter; }) : list;
  var shownGroups = thinkGroupByModel(shown);
  var pendingAll = list.filter(thinkIsPending).length;
  var pendingShown = shown.filter(thinkIsPending).length;
  var reflectedAll = list.filter(thinkIsReflected).length;
  var html = crumb([["思考复盘"]]) + "<h1>思考复盘 · 按模型分类</h1>" +
    '<p class="lede">每次智能作答 / AI 出谜的<b>完整思考过程</b>都会记录在这里，按<b>渠道 / 模型</b>分类——' +
    "不同模型思考方式不同，复盘迭代对症下药，不混在一起。导出为 <b>MD</b>：可单条导出、" +
    "全部导出为一个 MD（按模型分章），或按模型拆成多个 MD 文件。</p>" +
    '<p class="lede">忙时先攒着：智能作答记录会自动标<b>「待反思」</b>，事后在每条里补正确答案' +
    "（解析可选，只给正解模型会反推扣合、推不通标疑点），可勾选多条<b>批量逐条反思</b>，" +
    "规律按模型存入经验库，下次同类题自动注入。列表每条直接显示<b>它答了什么</b>：" +
    "已核对的标 <b>✓答对/✗答错→正解</b>，没核对的标待反思；展开后答案与解析置顶、思考过程在后。" +
    "已反思的原记录<b>不会自动删除</b>，想清理时点该条的删除按钮，或用下方「清理已反思记录」批量删（会先确认条数）。</p>" +
    '<div class="notice" id="thinkPendingBar">待反思 <b id="thinkPendingCount">' + pendingAll +
    "</b> 条" + (filter ? "（当前筛选内 " + pendingShown + " 条）" : "") +
    '　<label class="meta"><input type="checkbox" id="thinkBatchBank" checked> 反思时同时把正解存进我的题库</label>' +
    '　<button class="btn plain small" type="button" id="thinkPickAll">全选待反思</button>' +
    ' <button class="btn small" type="button" id="thinkBatchReflect">批量反思已勾选</button>' +
    ' <button class="btn plain small" type="button" id="thinkCleanReflected"' +
    (reflectedAll ? "" : " disabled") + '>清理已反思记录（<span id="thinkReflectedCount">' +
    reflectedAll + '</span> 条）</button>' +
    ' <span class="meta" id="thinkBatchFb"></span></div>' +
    '<div class="notice">隐私：思考记录<b>只存本机浏览器</b>（localStorage），不上传服务器；' +
    "保留最近 " + THINK_MAX + " 条，单条思考超 " + THINK_REASON_CAP + " 字截断保存并标注。清浏览器数据即清除。</div>" +
    '<div class="toolbar"><div class="field grow"><label for="thinkFilter">按模型筛选</label>' +
    '<select id="thinkFilter"><option value="">全部模型（' + list.length + ' 条）</option>' +
    groups.map(function (g) {
      return '<option value="' + esc(g.modelKey) + '"' + (filter === g.modelKey ? " selected" : "") +
        ">" + esc(g.modelKey) + "（" + g.records.length + " 条）</option>";
    }).join("") + "</select></div>" +
    '<div class="btnrow" style="margin:0">' +
    '<button class="btn" type="button" id="thinkExportAll"' + (shown.length ? "" : " disabled") + ">导出 MD（按模型分章）</button>" +
    '<button class="btn plain" type="button" id="thinkExportSplit"' + (shown.length ? "" : " disabled") + ">按模型拆分导出多个 MD</button>" +
    '<button class="btn plain" type="button" id="thinkClear"' + (list.length ? "" : " disabled") + ">清空全部记录</button>" +
    "</div></div>" +
    '<p class="meta" id="thinkFb"></p>';
  if (!list.length) {
    html += '<div class="notice">暂无思考记录。去 <a href="#/solve">AI 解谜助手</a> 让 AI 作答一次，' +
      "完整思考过程会自动记录到这里（推理型模型如 DeepSeek reasoner 会返回思考；非推理模型可能无思考返回，会如实标注）。</div>";
  } else if (!shown.length) {
    html += '<div class="notice">该模型暂无记录。</div>';
  } else {
    shownGroups.forEach(function (g) {
      html += "<h2>" + esc(g.modelKey) + "（" + g.records.length + " 条）</h2>";
      g.records.forEach(function (rec) {
        var pending = thinkIsPending(rec);
        html += '<details style="border:1px solid var(--line);border-radius:8px;padding:10px 14px;margin:10px 0">' +
          "<summary style=\"cursor:pointer\">" +
          /* v2.10.3 列表每条右侧直接删除，不用展开；点击不触发展开，确认后才删 */
          '<button class="btn plain small thinkDel thinkDelQuick" type="button" data-id="' + rec.id +
          '" title="删除这条记录" aria-label="删除这条记录">✕ 删除</button>' +
          (pending ? '<input type="checkbox" class="thinkPick" data-id="' + rec.id +
            '" aria-label="勾选批量反思" title="勾选后可批量反思"> ' : "") +
          "<b>" + esc(thinkTime(rec.at)) + "</b> · " + esc(rec.kind) +
          " · " + esc(rec.face || "（无谜面）") + (rec.cat ? "（" + esc(rec.cat) + "）" : "") +
          ' <span class="tag hot">' + esc(rec.modelKey) + "</span>" +
          (rec.reflectedAt ? ' <span class="tag">已反思</span>' : "") +
          thinkAnswerLineHtml(rec) +
          ' <span class="meta">思考 ' + rec.reasoningChars + " 字 · " +
          (rec.durationMs / 1000).toFixed(1) + " 秒 · prompt " + rec.promptChars + " 字" +
          (rec.error ? " · 失败" : "") + (rec.truncated ? " · 已截断" : "") + "</span></summary>" +
          '<p class="meta">谜面：' + esc(rec.face || "（无）") + "　谜目：" + esc(rec.cat || "（未给出）") +
          "　提示：" + esc(rec.hint || "（无）") + "　调用 " + (rec.calls ? rec.calls.length : 0) + " 次" +
          (rec.totalPromptChars !== rec.promptChars ? "　含重试 prompt 共 " + rec.totalPromptChars + " 字" : "") + "</p>" +
          thinkAnswerDetailHtml(rec) +
          "<h3>思考过程</h3>" +
          (rec.reasoning ? '<pre class="streambox" style="max-height:420px">' + esc(rec.reasoning) + "</pre>"
            : '<p class="meta">（本次渠道/模型未返回思考过程）</p>') +
          "<h3>最终答案原文</h3>" +
          (rec.error ? '<p class="meta">调用失败：' + esc(rec.error) + "</p>"
            : '<pre class="streambox" style="max-height:300px">' + esc(rec.answer || "（无）") + "</pre>") +
          (rec.kind === "智能作答"
            ? '<div class="thinkReflectBox" data-id="' + rec.id + '">' +
              "<h3>补正解反思" + (rec.reflectedAt ? "（已反思，可改正解重新反思）" : "") + "</h3>" +
              '<div class="solve-field"><label>正确谜底（必填）</label>' +
              '<input type="text" class="thinkCorrectAns" data-id="' + rec.id + '" value="' +
              esc(rec.correctAnswer || "") + '" placeholder="正确答案" autocomplete="off"></div>' +
              '<div class="solve-field"><label>解析（可选：只填正确答案也可以，模型按正解反推扣合，推不通标疑点）</label>' +
              '<textarea class="thinkCorrectNote" data-id="' + rec.id + '" rows="3" ' +
              'placeholder="可留空；也可粘贴整段「谜底：… 解析：…」自动识别">' +
              esc(rec.correctExplain || "") + "</textarea></div>" +
              ocrMiniHtml("正解/解析截图拖进来、点进上面输入框粘贴截图、或点按钮上传：整段带「谜底：/解析：」自动拆，正解填正解框、解析填解析框。") +
              '<div class="btnrow"><button class="btn small thinkReflectOne" type="button" data-id="' +
              rec.id + '">补正解并二次反思</button></div>' +
              '<div class="thinkReflectOut" data-id="' + rec.id + '"></div>' +
              '<div class="feedback thinkReflectFb" data-id="' + rec.id + '"></div></div>'
            : "") +
          '<div class="btnrow"><button class="btn plain small thinkCopy" type="button" data-id="' + rec.id + '">复制本条 MD</button>' +
          '<button class="btn plain small thinkExportOne" type="button" data-id="' + rec.id + '">导出本条 MD</button>' +
          (thinkIsReflected(rec)
            ? '<button class="btn small thinkDel thinkDelReflected" type="button" data-id="' + rec.id +
              '">删除这条已反思记录</button>'
            : '<button class="btn plain small thinkDel" type="button" data-id="' + rec.id + '">删除本条</button>') +
          '</div>' +
          "</details>";
      });
    });
  }
  app.innerHTML = html;
  var sel = document.getElementById("thinkFilter");
  if (sel) sel.onchange = function () {
    location.hash = "#/think" + (sel.value ? "?model=" + encodeURIComponent(sel.value) : "");
  };
  function byId(id) { return list.filter(function (r) { return r.id === id; })[0]; }
  var ea = document.getElementById("thinkExportAll");
  if (ea) ea.onclick = function () {
    downloadMD(thinkFileName(filter || "全部模型"), thinkAllMD(shown));
  };
  var es = document.getElementById("thinkExportSplit");
  if (es) es.onclick = function () {
    shownGroups.forEach(function (g, i) {
      setTimeout(function () { downloadMD(thinkFileName(g.modelKey), thinkOneModelMD(g)); }, i * 450);
    });
    var fb = document.getElementById("thinkFb");
    if (fb) fb.textContent = "正在按模型拆分导出 " + shownGroups.length +
      " 个 MD 文件（浏览器若拦截多个下载，请允许本站多文件下载，或改用「按模型分章」单文件导出）。";
  };
  var clr = document.getElementById("thinkClear");
  if (clr) clr.onclick = function () {
    if (!confirm("清空全部 " + list.length + " 条思考记录？此操作只清本机记录，不可恢复。")) return;
    thinkSaveList([]); viewThink(qs);
  };
  /* 清理已反思：必须用户点击并确认才删，绝不自动删除；二次反思记录与待反思保留 */
  var cleanRef = document.getElementById("thinkCleanReflected");
  if (cleanRef) cleanRef.onclick = function () {
    var n = thinkLoad().filter(thinkIsReflected).length;
    if (!n) return;
    if (!confirm("删除 " + n + " 条已反思的智能作答记录？\n" +
      "反思规律已存经验库、二次反思记录保留，待反思记录不受影响。\n" +
      "删除不可恢复；想留档请先点「导出 MD」再清理。")) return;
    thinkCleanReflected(); viewThink(qs);
  };
  app.querySelectorAll(".thinkCopy").forEach(function (b) {
    b.onclick = function () { var r = byId(b.getAttribute("data-id")); if (r) copyText("# " + r.modelKey + "\n\n" + thinkRecordMD(r), b); };
  });
  app.querySelectorAll(".thinkExportOne").forEach(function (b) {
    b.onclick = function () { var r = byId(b.getAttribute("data-id"));
      if (r) downloadMD(thinkFileName(r.modelKey, "记录"), "# " + r.modelKey + "\n\n" + thinkRecordMD(r)); };
  });
  /* 历史补正解反思（单条/批量共用）：正解必填、解析可选 */
  function reflectOne(rec, btn) {
    var box = app.querySelector('.thinkReflectBox[data-id="' + rec.id + '"]');
    var ansEl = box && box.querySelector(".thinkCorrectAns");
    var noteEl = box && box.querySelector(".thinkCorrectNote");
    var outEl = box && box.querySelector(".thinkReflectOut");
    var fbEl = box && box.querySelector(".thinkReflectFb");
    var ans = ansEl ? ansEl.value.trim() : "", exp = noteEl ? noteEl.value.trim() : "";
    function fail(msg) {
      if (fbEl) { fbEl.className = "feedback show bad"; fbEl.textContent = msg; }
      return Promise.reject(new Error(msg));
    }
    if (!ans) return fail("先填正确谜底（解析可留空）。");
    var v = validateLearnEntry({ face: rec.face, cat: rec.cat, answer: ans, explain: exp });
    if (v.errors.length) return fail("先修正：" + v.errors.join("；"));
    var cfg = llmCfg();
    if (!cfg.key) return fail("未接入模型，无法二次反思；去模型设置填 Key 后再点。");
    var wrongSummary = (rec.reasoning
      ? rec.reasoning.slice(0, 600) + (rec.reasoning.length > 900 ? " …… " + rec.reasoning.slice(-300) : "")
      : "") + (rec.answer ? "\n最终答案原文：" + String(rec.answer).slice(0, 400) : "");
    if (btn) { btn.disabled = true; btn.textContent = "🏮 反思中…"; }
    if (outEl) outEl.innerHTML = '<div class="notice lantern-loading"><span class="flame">🏮</span>' +
      "<span>已把正解告诉 " + esc(cfg.model) + "，正在二次反思错因与规律…</span></div>" +
      '<pre class="streambox thinkReflectStream" hidden></pre>';
    if (fbEl) { fbEl.className = "feedback"; fbEl.textContent = ""; }
    var streamEl = outEl && outEl.querySelector(".thinkReflectStream");
    return runReflect({ cfg: cfg, p: { face: rec.face, cat: rec.cat, hint: rec.hint || "" },
      wrongAnswer: thinkWrongAnswer(rec), wrongSummary: wrongSummary, ans: ans, exp: exp,
      thinkId: rec.id,
      onDelta: function (content, reasoning) {
        if (!streamEl) return;
        streamEl.hidden = false;
        streamEl.textContent = (reasoning && !content ? "思考中…\n" + reasoning.slice(-600) : content);
        streamEl.scrollTop = streamEl.scrollHeight;
      } })
    .then(function (out) {
      var bankNote = "";
      var bankEl = document.getElementById("thinkBatchBank");
      if (!bankEl || bankEl.checked) {
        var res = learnAdd([{ face: rec.face, cat: rec.cat, answer: ans,
          explain: exp || out.refl.derivedExplain || "",
          source: exp ? "用户纠错·历史反思" : "用户纠错·只给正解" }], "verdict", true);
        bankNote = res.added.length ? "正解已存进我的题库。" : "题库未新增：" + res.skipped.join("；") + "。";
      }
      if (outEl) outEl.innerHTML = reflectResultHtml(out.refl, out.modelKey, bankNote);
      if (fbEl) { fbEl.className = "feedback show ok";
        fbEl.textContent = "反思完成，规律已存入经验库（按模型 " + out.modelKey + " 标注）；原记录已标记已反思、不会自动删除，想清理点本条删除按钮或上方「清理已反思记录」" +
          (exp ? "。" : "；本次只给了正确答案，解析由模型反推" + (out.refl.doubt ? "，含疑点标注。" : "。")); }
      var ansLine = app.querySelector('.thinkAnsLine[data-id="' + rec.id + '"]');
      if (ansLine) ansLine.outerHTML = thinkAnswerLineHtml(Object.assign({}, rec,
        { correctAnswer: ans, correctExplain: exp || out.refl.derivedExplain || "",
          reflectedAt: new Date().toISOString() }));
      var pick = app.querySelector('.thinkPick[data-id="' + rec.id + '"]');
      if (pick) { pick.checked = false; pick.disabled = true; }
      var cnt = document.getElementById("thinkPendingCount");
      if (cnt) cnt.textContent = thinkLoad().filter(thinkIsPending).length;
      var rcnt = document.getElementById("thinkReflectedCount");
      if (rcnt) rcnt.textContent = thinkLoad().filter(thinkIsReflected).length;
      var cbtn = document.getElementById("thinkCleanReflected");
      if (cbtn) cbtn.disabled = !thinkLoad().filter(thinkIsReflected).length;
      return out;
    }, function (err) {
      if (outEl) outEl.innerHTML = "";
      if (fbEl) { fbEl.className = "feedback show bad";
        fbEl.textContent = "二次反思失败：" + err.message + "。" + llmErrHint(err, cfg) + "可重试。"; }
      throw err;
    })
    .then(function (out) { if (btn) { btn.disabled = false; btn.textContent = "补正解并二次反思"; } return out; },
      function (err) { if (btn) { btn.disabled = false; btn.textContent = "补正解并二次反思"; } throw err; });
  }
  app.querySelectorAll(".thinkReflectOne").forEach(function (b) {
    b.onclick = function () {
      var r = byId(b.getAttribute("data-id"));
      if (r) reflectOne(r, b).catch(function () {});
    };
  });
  /* 粘贴整段自动识别谜底/解析 */
  app.querySelectorAll(".thinkReflectBox").forEach(function (box) {
    box.addEventListener("paste", function (e) {
      var text = (e.clipboardData || window.clipboardData).getData("text");
      if (!/(谜底|答案|解析|谜法|扣合)\s*[：:]/.test(text)) return;
      var parsed = parseEntry(text);
      if (!parsed.answer && !parsed.explain) return;
      e.preventDefault();
      if (parsed.answer) box.querySelector(".thinkCorrectAns").value = parsed.answer;
      if (parsed.explain) box.querySelector(".thinkCorrectNote").value = parsed.explain;
    });
  });
  app.querySelectorAll(".thinkReflectBox").forEach(function (box) {
    bindOcrMini(box, function (text) {
      return applyOcrCorrect(text, box.querySelector(".thinkCorrectAns"),
        box.querySelector(".thinkCorrectNote"));
    }, [box.querySelector(".thinkCorrectAns"), box.querySelector(".thinkCorrectNote")]);
  });
  app.querySelectorAll(".thinkPick").forEach(function (c) {
    c.addEventListener("click", function (e) { e.stopPropagation(); });
  });
  var pickAll = document.getElementById("thinkPickAll");
  if (pickAll) pickAll.onclick = function () {
    app.querySelectorAll(".thinkPick:not(:disabled)").forEach(function (c) { c.checked = true; });
  };
  var batchBtn = document.getElementById("thinkBatchReflect");
  if (batchBtn) batchBtn.onclick = function () {
    var ids = [];
    app.querySelectorAll(".thinkPick:checked").forEach(function (c) { ids.push(c.getAttribute("data-id")); });
    var bfb = document.getElementById("thinkBatchFb");
    if (!ids.length) { if (bfb) bfb.textContent = "先勾选待反思记录，并在每条里填好正确谜底（解析可选）。"; return; }
    batchBtn.disabled = true;
    var done = 0, failed = 0;
    var chain = Promise.resolve();
    ids.forEach(function (id, i) {
      chain = chain.then(function () {
        if (bfb) bfb.textContent = "批量反思中：第 " + (i + 1) + " / " + ids.length + " 条…";
        var r = thinkLoad().filter(function (x) { return x.id === id; })[0] || byId(id);
        var btn = app.querySelector('.thinkReflectOne[data-id="' + id + '"]');
        return reflectOne(r, btn).then(function () { done++; }, function () { failed++; });
      });
    });
    chain.then(function () {
      batchBtn.disabled = false;
      if (bfb) bfb.textContent = "批量反思完成：成功 " + done + " 条" +
        (failed ? "，失败 " + failed + " 条（看各条提示，补正解后可重试）" : "") +
        "；待反思还剩 " + thinkLoad().filter(thinkIsPending).length + " 条。";
    });
  };
  app.querySelectorAll(".thinkDel").forEach(function (b) {
    b.onclick = function (ev) {
      /* 列表右侧快捷删除在 summary 内：阻止展开/收起，只删这一条 */
      if (ev) { ev.preventDefault(); ev.stopPropagation(); }
      var r = byId(b.getAttribute("data-id"));
      var msg = r && thinkIsReflected(r)
        ? "删除这条已反思记录？反思规律已存经验库、二次反思记录保留。删除不可恢复；想留档请先导出本条 MD。"
        : "删除这条思考记录" + (r && thinkIsPending(r) ? "（待反思，删后不能再补正解反思）" : "") +
          "？删除不可恢复；想留档请先导出本条 MD。";
      if (!confirm(msg)) return;
      thinkSaveList(thinkLoad().filter(function (x) { return x.id !== b.getAttribute("data-id"); }));
      viewThink(qs);
    };
  });
}

/* 调模型并解析JSON：解析失败自动重试一次；requireSteps 时 steps/重组缺失自动追问补解析一次（不改谜底） */
function callLLMJSON(cfg, messages, maxTokens, onDelta, opts) {
  opts = opts || {};
  var thinkCtx = opts.think ? thinkBegin(cfg, messages, opts.think) : null;
  if (thinkCtx) cfg = Object.assign({}, cfg, { _thinkCtx: thinkCtx });
  function supplement(r) {
    r = normalizeSolve(r);
    if (!opts.requireSteps || !r || !r.answer || solveComplete(r)) return Promise.resolve(r);
    var noThink = /qwen/i.test(cfg.model || "") ? "\n/no_think" : "";
    /* v2.10.0 补解析只发题目+谜底+格式，不重发全上下文（旧版整段重发=模型重想一遍） */
    var ask = [{ role: "system", content: SOLVE_SYSTEM_PROMPT },
      { role: "user", content:
      "谜面「" + (opts.face || "") + "」谜目「" + (opts.cat || "未给出") + "」" +
      (opts.hint ? "提示「" + opts.hint + "」" : "") +
      "谜底已定为「" + r.answer + "」，不得更改。只补逐段扣合解析：" +
      "steps 逐段覆盖谜面每段，detail 写「原文片段→操作→所得部件」；reassembly 写部件如何拼回谜底。" +
      "推不通就在 notes 标存疑，禁止硬编。只输出一个JSON对象：" +
      '{"steps":[{"segment":"谜面原文片段","detail":"原文片段→操作→所得部件","result":"中间结果"}],' +
      '"reassembly":"拼回谜底","answer":"' + r.answer + '","grid":null,"methods":["主法","辅法"],' +
      '"check":"校验一句话","confidence":"存疑","notes":"疑点（无则空）"}' + noThink }];
    return callLLM(cfg, ask, Math.min(4000, Math.max(maxTokens || 2000, 3000)), onDelta)
      .then(function (txt3) {
        var r3 = normalizeSolve(extractJSON(txt3) || salvageAnswer(txt3) || {});
        var steps = normSteps(r3);
        if (!r.steps.length && steps.length) r.steps = steps;
        if (!normReassembly(r) && normReassembly(r3)) r.reassembly = normReassembly(r3);
        if ((!r.methods || !r.methods.length) && r3.methods && r3.methods.length) r.methods = r3.methods;
        if (!r.validation && r3.validation) r.validation = r3.validation;
        if (r3.notes && !r.notes) r.notes = r3.notes;
        r._stepsSupplementTried = true;
        r._stepsSupplemented = solveComplete(r);
        return r;
      })
      .catch(function () { r._stepsSupplementTried = true; return r; });
  }
  var mainPromise = callLLM(cfg, messages, maxTokens, onDelta).then(function (txt) {
    var r = extractJSON(txt);
    if (r) return supplement(r);
    var noThink = /qwen/i.test(cfg.model || "") ? "\n/no_think" : "";
    var retry = messages.concat([{ role: "user", content:
      "上次输出无法解析为JSON。立即重新回答，严格遵守：禁止思考过程、禁止英文推理、禁止解释文字、禁止markdown代码块。" +
      "你的全部输出必须以 { 开头、以 } 结尾，只输出一个JSON对象本身，包含题目要求的全部字段" +
      (opts.requireSteps ? "，steps 数组与 reassembly 必填且排在 answer 之前，禁止只给 answer" : "") + "。" + noThink }]);
    /* 重试给足额度：推理模型思考占 token，2000 常被耗尽写不到 JSON */
    return callLLM(cfg, retry, Math.min(4000, Math.max(maxTokens || 2000, 3000)), onDelta).then(function (txt2) {
      var r2 = extractJSON(txt2);
      if (r2) return supplement(r2);
      var salv = salvageAnswer(txt2) || salvageAnswer(txt);
      if (salv) return supplement(salv);
      var raw = String(txt2 || txt || "").replace(/\s+/g, " ").trim().slice(0, 300);
      throw new Error("模型未按 JSON 输出（已自动重试一次）。模型原文摘要：" + (raw || "（空）"));
    });
  });
  return mainPromise.then(function (r) { thinkFinish(thinkCtx, r, null); return r; },
    function (err) { thinkFinish(thinkCtx, null, err); throw err; });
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
    '<p class="lede"><b>两步接入：选渠道 → 填 Key → 保存。</b>接口地址、推荐模型、调用模式已按渠道预填好，不用改；想换模型或自定义接口再展开「高级选项」。可存多条 Key 轮换防限流，429 时自动切换。' +
    "<b>Key 只存在你这台设备的浏览器本地（localStorage），不上传本站服务器</b>；代理模式下 Key 经本站 Workers 转发给模型厂商，只过路、不落盘、不记录。</p>" +
    '<h2>我的配置</h2><div id="cfgList"></div>' +
    '<h2 id="formTitle">添加新配置</h2>' +
    '<form class="toolbar" id="sf" style="align-items:start">' +
    '<div class="field grow"><label for="prov">① 选渠道（免费的排前面）</label><select id="prov">' +
      PROVIDERS.map(function (p) { return '<option value="' + p.id + '">' + (p.free ? "免费 · " : "") + esc(p.name) + "</option>"; }).join("") +
      '</select><span class="meta" id="provNote"></span></div>' +
    '<div class="field grow"><label for="key">② 填 API Key（只存本机）</label><input type="password" id="key" placeholder="粘贴 Key，常见格式会自动识别渠道" autocomplete="off"></div>' +
    '<details style="flex-basis:100%"><summary class="meta">高级选项（接口地址 / 模型 / 模式 / 名称，一般不用改）</summary>' +
    '<div class="toolbar" style="align-items:start;margin-top:8px">' +
    '<div class="field grow"><label for="cfgName">配置名称</label><input type="text" id="cfgName" placeholder="留空自动用渠道名"></div>' +
    '<div class="field grow"><label for="baseUrl">接口地址 Base URL</label><input type="text" id="baseUrl" placeholder="https://…/v1"></div>' +
    '<div class="field grow"><label for="model">模型名</label><input type="text" id="model" placeholder="如 deepseek-chat"></div>' +
    '<div class="field"><label for="mode">调用模式</label><select id="mode">' +
      '<option value="direct">直连（浏览器→厂商）</option>' +
      '<option value="proxy">代理（经本站 Workers）</option></select>' +
      '<span class="meta">已按渠道自动选；直连失败（跨域）时改代理</span></div>' +
    '</div></details>' +
    '<div style="flex-basis:100%">' + ocrMiniHtml("配置截图可识别填入名称/Base URL/模型名（带标签自动拆）；API Key 请粘贴不要截图识别，防识别错字与泄露。") + "</div>" +
    '<div class="btnrow" style="margin:0"><button class="btn" type="submit" id="saveBtn">③ 保存并使用</button>' +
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
  bindOcrMini(document.getElementById("sf"), function (text) {
    var t = String(text || ""), filled = [], m;
    if ((m = t.match(/(?:base\s*url|接口地址|地址)\s*[：:]\s*(https?:\/\/[^\s]+)/i))) {
      document.getElementById("baseUrl").value = m[1].replace(/\/$/, ""); filled.push("Base URL");
    } else if ((m = t.match(/https?:\/\/[^\s]+/))) {
      document.getElementById("baseUrl").value = m[0].replace(/\/$/, ""); filled.push("Base URL");
    }
    if ((m = t.match(/(?:模型名?|model)\s*[：:]\s*([^\s，,；;]+)/i))) {
      document.getElementById("model").value = m[1]; filled.push("模型名");
    }
    if ((m = t.match(/(?:配置名称|名称)\s*[：:]\s*([^\n，,；;]+)/))) {
      document.getElementById("cfgName").value = m[1].trim(); filled.push("配置名称");
    }
    return filled.length ? "已填入：" + filled.join("、") + "，请逐字核对（尤其模型名）。"
      : "没识别出地址/模型名标签，请手动填或换带标签的截图。";
  }, ["cfgName", "baseUrl", "model"].map(function (id) { return document.getElementById(id); }));
  function note() {
    var p = PROVIDERS.filter(function (x) { return x.id === prov.value; })[0];
    document.getElementById("provNote").textContent = p ? p.note : "";
  }
  function fillForm(c) {
    document.getElementById("cfgName").value = c ? (c.name || "") : "";
    prov.value = c ? c.provider : PROVIDERS[0].id;
    document.getElementById("baseUrl").value = c ? c.baseUrl : PROVIDERS[0].baseUrl;
    document.getElementById("model").value = c ? c.model : PROVIDERS[0].model;
    document.getElementById("key").value = c ? c.key : "";
    document.getElementById("mode").value = c ? c.mode : (PROVIDERS[0].cors ? "direct" : "proxy");
    document.getElementById("formTitle").textContent = c ? "编辑配置：" + (c.name || providerName(c.provider)) : "添加新配置";
    document.getElementById("saveBtn").textContent = c ? "保存修改" : "③ 保存并使用";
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
    fb.innerHTML = c.key ? '已保存，正在自动测试连接…' : "已保存（未填 Key，智能作答暂不可用，站内检索照常）。";
    if (c.key) testCfg(c);
    editingId = ""; fillForm(null);
  };
  document.getElementById("newBtn").onclick = function () {
    editingId = ""; fillForm(null);
    clearAllOcrIn(document.getElementById("sf")); /* 清空表单一并移除图片（v2.10.1） */
  };
  document.getElementById("testBtn").onclick = function () { testCfg(readForm()); };
  document.getElementById("key").addEventListener("input", function () {
    var pid = detectProviderByKey(this.value.trim());
    if (pid && pid !== prov.value && !editingId) {
      prov.value = pid; prov.onchange();
      fb.className = "feedback show info";
      fb.textContent = "已按 Key 格式自动识别渠道：" + providerName(pid) + "（地址/模型已预填，只管保存）";
    }
  });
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
function callLLMOnce(cfg, messages, maxTokens, onDelta) {
  /* OpenRouter 推理模型思考占额度：抑制思考强度且不回传思考，防 max_tokens 被思考耗尽写不到 JSON。
     只对 OpenRouter 发送；其他渠道不认识该参数，上游报错时自动去掉重试（见下方 catch）。 */
  var useReasoning = !_paramBadReasoning[cfg.baseUrl + "|" + cfg.model] && (cfg.provider === "openrouter" || /openrouter\.ai/i.test(cfg.baseUrl || "") || /qwen|glm|deepseek-r1|reason|think/i.test(cfg.model || ""));
  var attemptStart = 0;
  function attempt(stream, withReasoning) {
    attemptStart = Date.now();
    var url, payload;
    if (cfg.mode === "proxy") {
      url = "/api/llm";
      payload = { baseUrl: cfg.baseUrl, model: cfg.model, key: cfg.key,
                  messages: messages, temperature: 0.25, max_tokens: maxTokens || 600, stream: !!stream };
    } else {
      url = cfg.baseUrl + "/chat/completions";
      payload = { model: cfg.model, messages: messages, temperature: 0.25,
                  max_tokens: maxTokens || 600, stream: !!stream };
    }
    if (withReasoning) { payload.reasoning = { effort: "low", exclude: true }; payload.enable_thinking = false; }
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
          var _e = new Error(em + "（HTTP " + res.status + "）"); _e.status = res.status;
          var _ra = res.headers && res.headers.get("Retry-After");
          if (_ra) _e.retryAfter = parseFloat(_ra) || 0;
          throw _e;
        }
        var msg = j.choices && j.choices[0] && j.choices[0].message;
        var content = llmText(msg && msg.content);
        var reasoning = llmReasoning(msg);
        thinkNote(cfg._thinkCtx, cfg, messages, content, reasoning, Date.now() - attemptStart, "非流式");
        /* content 为空但有思考过程：判通并回退用 reasoning（作答/出谜再从中提取 JSON） */
        if (!content && reasoning) { if (onDelta) onDelta("", reasoning); return reasoning; }
        if (!content) throw new Error("模型未返回内容" +
          (llmSnippet(txt) ? "，响应摘要：" + llmSnippet(txt) : "（响应为空）"));
        if (onDelta) onDelta(content, reasoning);
        if (j.choices[0].finish_reason === "length") content += "\n[[FINISH_LENGTH]]";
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
          thinkNote(cfg._thinkCtx, cfg, messages, content, reasoning, Date.now() - attemptStart, "流式");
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
      if (useReasoning && !got && /reasoning|enable_thinking|unknown.*(parameter|field)|unrecognized|unsupported|invalid/i.test(String((err && err.message) || err))) {
        _paramBadReasoning[cfg.baseUrl + "|" + cfg.model] = 1; /* 记住不兼容，下次不再发送 */
        return attempt(stream, false);
      }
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

/* ===== 统一模型调用层 v2.6.5（借鉴 WeduBoard MODEL-CALLS）=====
   串行队列+最小间隔防批量限流；429/5xx/超时指数退避重试并遵守 Retry-After；
   429 时自动切换到其他已存配置（failover）；参数不兼容自动去掉并记住；
   finish_reason=length 时翻倍 max_tokens 重试；空正文重试一次。 */
var _llmQueue = Promise.resolve(), _llmLastAt = 0, _paramBad = {}, _paramBadReasoning = {};
function _sleep(ms){return new Promise(function(r){setTimeout(r,ms);});}
function _isRetryable(e){var m=String((e&&e.message)||e);return (e&&[408,425,429,499,500,502,503,504].indexOf(e.status)>=0)||/429|502|503|504|超时|timed?\s*out|rate limit|限流|Failed to fetch|NetworkError/i.test(m);}
function _is429(e){return (e&&e.status===429)||/429|rate limit|限流/i.test(String((e&&e.message)||e));}
function callLLM(cfg, messages, maxTokens, onDelta){
  var run=function(){return _callLLMInner(cfg,messages,maxTokens,onDelta,0);};
  var p=_llmQueue.then(run,run);
  _llmQueue=p.then(function(){},function(){});
  return p;
}
function _callLLMInner(cfg,messages,maxTokens,onDelta,depth){
  var gap=Math.max(0,3000-(Date.now()-_llmLastAt));
  return _sleep(gap).then(function(){
    _llmLastAt=Date.now();
    var attemptNo=0;
    function go(){
      attemptNo++;
      return callLLMOnce(cfg,messages,maxTokens,onDelta).then(function(txt){
        if(/\[\[FINISH_LENGTH\]\]/.test(txt||"")){
          var clean=String(txt).replace("[[FINISH_LENGTH]]","");
          if(attemptNo<2 && (maxTokens||600)<4000)
            return _sleep(800).then(function(){maxTokens=Math.min(4000,(maxTokens||600)*2);return go();});
          return clean;
        }
        if(!String(txt||"").trim() && attemptNo<2) return _sleep(1000).then(go);
        return txt;
      }).catch(function(err){
        var m=String((err&&err.message)||err);
        if(/temperature|response_format|stream_options|max_tokens/i.test(m)&&/unknown|unrecognized|unsupported|not support|invalid/i.test(m)&&attemptNo<3){
          _paramBad[cfg.baseUrl+"|"+cfg.model]=1; return _sleep(500).then(go);
        }
        if(_is429(err)&&depth<2){
          var st=llmStore();
          var alt=st.list.filter(function(x){return x.id!==cfg.id&&x.key&&x.baseUrl&&x.model;})[0];
          if(alt&&onDelta)onDelta("（当前配置被限流，自动切换到「"+(alt.name||providerName(alt.provider))+"」重试…）","");
          if(alt){if(cfg._thinkCtx)alt=Object.assign({},alt,{_thinkCtx:cfg._thinkCtx});return _sleep(1500).then(function(){return _callLLMInner(alt,messages,maxTokens,onDelta,depth+1);});}
        }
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

function validateRiddle(r) {
  var errs = [];
  if (!r.face || !r.answer) errs.push("谜面或谜底为空");
  var faceSet = {}, i, ch;
  for (i = 0; i < (r.face || "").length; i++) faceSet[r.face[i]] = 1;
  for (i = 0; i < (r.answer || "").length; i++) { ch = r.answer[i]; if (faceSet[ch]) errs.push("面底相犯：底含面中字「" + ch + "」"); }
  if (r.category && /(打一字|\d+笔字)/.test(r.category) && norm(r.answer).length !== 1) errs.push("谜目为一字但谜底不是一字");
  var need = strokeNeedOf(r.category || "");
  if (need && _hanziMap && norm(r.answer).length === 1) {
    var hit = _hanziMap[norm(r.answer)];
    if (hit && hit[4] && hit[4] !== need) errs.push("笔画不符：谜目要求 " + need + " 笔，谜底「" + norm(r.answer) + "」为 " + hit[4] + " 画");
    if (!hit) errs.push("笔画未核：谜底字不在汉字库，无法核对 " + need + " 笔要求");
  }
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
    var sys = "你是灯谜制谜专家。严格按指定方法出谜。思考归思考，最终只输出一个JSON对象本身，禁止解释文字、禁止markdown代码块。" +
      "硬规则：face（谜面）必填且非空，写一句通顺谜面；面底不犯（谜底不得含谜面中任何字）；谜目与谜底字数/类别匹配；别解成立、扣合唯一；谜面不抛荒。" +
      "禁止只给谜底、禁止省略 face 字段。";
    var userBase = "方法：" + u.title + "（" + u.summary + "）" +
      (u.io ? "操作：" + u.io.operation + "；线索词：" + u.io.cueWords.join("/") + "；校验：" + u.io.validation + "。" : "") +
      "难度：" + diff + "/5。谜目：" + cat + "。" +
      '严格按此字段顺序输出 JSON（四个字段缺一不可，face 第一个）：' +
      '{"face":"这里写完整谜面（一句话）","category":"' + cat + '","answer":"谜底","explain":"扣合说明（逐字扣合）"}';
    function genAttempt(retryNote) {
      var user = userBase + (retryNote || "");
      return callLLMJSON(cfg, [{ role: "system", content: sys }, { role: "user", content: user }], 3000, streamRender("genStream"),
        { think: { kind: "AI出谜", face: "（出谜）" + u.title + (retryNote ? "·纠错重试" : ""), cat: cat, hint: "难度" + diff + "/5" } })
        .then(function (raw) {
          var r = normalizeGenerated(raw);
          if (!r.face || !r.answer) { /* 字段仍缺：从原文打捞补齐 */
            var salv = salvageGenerated(JSON.stringify(raw || ""));
            if (salv) { r.face = r.face || salv.face; r.answer = r.answer || salv.answer; }
          }
          if (!r.category) r.category = cat;
          r.methods = [mId]; r.difficulty = diff;
          return r;
        });
    }
    genAttempt("")
      .then(function (r) {
        var errs = validateRiddle(r);
        if (!errs.length) return r;
        /* v2.10.1：校验不过自动带纠错提示重试一次（此前直接报错让用户手动重出） */
        flow.innerHTML = '<div class="notice">第一次出题未通过校验（' + esc(errs.join("；")) +
          "），正在自动纠错重试…</div>" + '<pre class="streambox" id="genStream" hidden></pre>';
        return genAttempt("【纠错重试】上次输出不合格：" + errs.join("；") +
          (r.answer ? "。上次只给了谜底「" + r.answer + "」" : "") +
          "。这次必须先写完整谜面填入 face 字段，再写 category/answer/explain，四字段齐全，face 不得为空、不得只给谜底。换一道新题也可以。")
          .then(function (r2) {
            var errs2 = validateRiddle(r2);
            if (errs2.length) {
              var e = new Error("自动重试一次仍未通过校验：" + errs2.join("；") +
                "。谜面「" + (r2.face || "（空）") + "」谜底「" + (r2.answer || "（空）") +
                "」。该模型出谜格式不稳定，可换个模型、降低难度，或点出题再试。");
              e._genFail = true; throw e;
            }
            return r2;
          });
      })
      .then(function (r) {
        flow.innerHTML = '<div class="riddlebox"><div class="cat">谜目：' + esc(r.category || cat) +
          " · 方法：" + esc(methodName(mId)) + " · 难度 " + "★".repeat(diff) +
          '</div><div class="face">' + esc(r.face) + "</div>" +
          '<div class="answerline"><input type="text" id="aiAns" placeholder="输入你的谜底" autocomplete="off" aria-label="谜底">' +
          '<button class="btn" id="aiSubmit">提交</button><button class="btn plain" id="aiReveal">看答案</button></div>' +
          ocrMiniHtml("手写/截图答案拖进来、点进答题框粘贴截图、或点按钮上传，识别后填入谜底框。") +
          '<div class="feedback" id="aiFb"></div></div>';
        bindOcrMini(flow, function (text) {
          var d = parseEntry(text);
          var v = d.answer || String(text || "").replace(/\s+/g, "").slice(0, 16);
          document.getElementById("aiAns").value = v;
          return "已填入谜底「" + v + "」，核对后提交。";
        }, [document.getElementById("aiAns")]);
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
        flow.innerHTML = '<div class="notice">出题失败：' + esc(err.message) + "。" + (err._genFail ? "" : esc(llmErrHint(err, cfg))) +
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
    "<li><b>题库</b>：字谜/歇后语/例谜/我的题库四 tab 全量分页浏览与搜索，字谜可按 human/gen 来源筛选；" +
    "手册 29 例状态如实标注（用户给定/推断/待核候选），待核不冒充确解。“我的题库”是经验库里学过的谜题。</li>" +
    "<li><b>AI 出谜（辅助）</b>：按方法/难度实时出谜练习。</li></ul>" +
    "<h2>自我迭代：补一条解析，系统就学会</h2><ul class=\"points\">" +
    "<li><b>入库</b>：在<a href=\"#/learn\">经验库</a>里填谜面/谜目/谜底/解析（或粘贴整段文本自动识别、批量导入 JSON），" +
    "系统先按面底不犯、谜目字数、笔画等硬规则校验，通过后存进“我的题库”。</li>" +
    "<li><b>读懂解析</b>：从解析里识别操作词（去/加/取半/谐音/借代…）推断方法链，并拆成“谜面分段→操作→所得”的步骤。</li>" +
    "<li><b>调用</b>：解题时经验库条目参与相似检索（同面直接给谜底与解析）、线索规律给方法推荐加权、" +
    "AI 作答的提示词会注入同类已学解析作为示例；每次入库都会生成新的策略版本号。</li>" +
    "<li><b>复盘</b>：AI 作答后可判定 ✓/✗；✗ 时补上正解与解析，系统立即学习并把错因留档。" +
    "经验库页有判定准确率、错误标签统计，以及“回放自评”（用经验库自身当考题，算方法推荐 top1/top3 命中率）。</li>" +
    "<li><b>升级为全站经验</b>：本机经验可导出 JSON，并入仓库 <code>learn/corpus.json</code> 的 items，" +
    "运行 <code>python3 build_learning.py</code> 重新生成 <code>data/learning.json</code>，再升 SW 缓存版本，即完成一次发布级升级。</li></ul>" +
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
    "<li>收藏/纠错、我的题库与经验规律、解题记录、模型设置（含 Key）只存在本机浏览器 localStorage，不上传服务器；清浏览器数据即清除。</li>" +
    "<li><b>思考复盘</b>：每次智能作答/AI出谜的完整思考过程只存本机（最近 100 条），按渠道/模型分类，可在<a href=\"#/think\">思考复盘</a>页按模型筛选、导出 MD；智能作答记录标「待反思」，事后补正确答案（解析可选）可单条或勾选多条批量二次反思，规律存经验库；作答有问题可在结果区继续追问多轮修正（类型：追问修正），满意一键存经验库。</li>" +
    "<li>全站共享的经验库来自仓库 <code>learn/corpus.json</code>（构建期生成 data/learning.json），不含任何本机数据。</li>" +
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
  else if (path === "learn") viewLearn();
  else if (path === "think") viewThink(qs);
  else if (path === "method") { /* 旧按法刷题 → 题库按法筛选 */
    location.hash = "#/bank" + (qs.get("m") ? "?m=" + qs.get("m") : ""); return; }
  else if (path === "play" || path === "wrong") { location.hash = "#/bank"; return; }
  else if (path === "ai") viewAI(qs);
  else if (path === "settings") viewSettings();
  else if (path === "help") viewHelp();
  else viewHome();
}
window.addEventListener("hashchange", route);
/* 自学习内核对外接口：页面内部使用，也便于脚本化导入经验包与自测 */
window.DengmiLearn = {
  parseEntry: parseEntry, inferMethods: inferMethods, extractSteps: extractSteps,
  validate: validateLearnEntry, add: learnAdd, update: learnUpdate, model: learnModel, hint: learnHint,
  build: buildLearnModel, replay: replayAccuracy, pack: learnPack,
  backup: learnBackup, previewBackup: learnBackupPreview, restore: learnRestore,
  local: learnLocal, save: learnSaveLocal,
  follow: { messages: followMessages, summary: followSummary, resultHtml: followResultHtml },
  reflect: { load: reflectLoad, save: reflectSave, relevant: reflectRelevant,
    ctx: reflectCtx, messages: reflectMessages, normalize: normalizeReflect, run: runReflect },
  think: { load: thinkLoad, saveList: thinkSaveList, begin: thinkBegin, note: thinkNote,
    finish: thinkFinish, recordMD: thinkRecordMD, allMD: thinkAllMD,
    oneModelMD: thinkOneModelMD, group: thinkGroupByModel, fileName: thinkFileName,
    isPending: thinkIsPending, isReflected: thinkIsReflected, cleanReflected: thinkCleanReflected,
    markReflected: thinkMarkReflected, wrongAnswer: thinkWrongAnswer,
    answerInfo: thinkAnswerInfo, answerLine: thinkAnswerLineHtml, answerDetail: thinkAnswerDetailHtml,
    callJSON: callLLMJSON },
  load: loadLearning, strategy: function () { return learnModel().strategy; }
};
var _ft=document.querySelector(".footer p"); if(_ft)_ft.innerHTML += " · 版本 v"+VER;
route();
if ("serviceWorker" in navigator) {
  window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
}
})();
