"use strict";
/* 溪寒灯谜 · learner */
window.DengmiCore = window.DengmiCore || {};
window.DengmiCore.learner = function ({norm,faceKey,extractSteps,inferMethods,learnModel,hash8}) {
/* 线索词统计：双字组全覆盖 + 常见提示字单字，避免长谜面 token 爆炸 */
var LEARN_CUE_CHARS = "头首初先终末尾边上下左右里外前后中去入加半合拼接见声谐代典形象残缺";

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
/* 构建学习模型：条目 + 线索规律（词→方法计数）+ 谜目先验 + 策略版本 */
function buildLearnModel(corpus, local, enabled) {
  var items = learnItemsOf(local, "mine").filter(function (x) { return x.explain.trim(); }), seen = {};
  items.forEach(function (x) { seen[faceKey(x.face, x.cat)] = 1; });
  learnItemsOf(corpus, "corpus").filter(function (x) { return x.explain.trim(); }).forEach(function (x) {
    var k = faceKey(x.face, x.cat);
    if (seen[k]) return;
    seen[k] = 1;
    items.push(x);
  });
  var byFace = {}, cues = {}, cats = {}, hist = {}, tokens = {};
  items.forEach(function (it) {
    it.tokens = learnTokens(norm(it.face));
    it.tokens.forEach(function (t) { tokens[t] = (tokens[t] || 0) + 1; });
    var key = faceKey(it.face, it.cat);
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
/* 线索规律加权：谜面词在这条经验里出现 → 该法加分。 */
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
      var bonus = (n >= 3 ? 2.4 : (n === 2 ? 1.6 : 1)) * (t.length < 2 ? 0.4 : 1); /* 单字线索只作候选 */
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

return {learnItemsOf,learnTokens,buildLearnModel,learnHint};
};
