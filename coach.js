/* Pure offline helpers. No model calls, DOM, or persistent writes. */
(function (root) {
"use strict";
const clean = s => String(s || "").replace(/[\s\p{P}]/gu, "");
const chars = s => Array.from(clean(s));
const key = arr => arr.slice().sort().join("");
function parse(text) {
  // Never fish for a JSON fragment inside examples or a rejected hypothesis.
  let t = String(text || "").trim().replace(/^(?:<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>\s*)+/i,"");
  const fence = t.match(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i);
  try {
    const obj = JSON.parse(fence ? fence[1] : t);
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : null;
  } catch (_) { return null; }
}
function features(face, hint) {
  const s = clean(face), tags = [];
  if (/离合|增损|拆字/.test(hint)) tags.push("离合");
  if (/[去无没不脱除失弃少缺落]/.test(s)) tags.push("减损");
  if (/[首初先始前头尾末终后]/.test(s)) tags.push("取位");
  if (/[脱去除无落失].{1,6}[头首始末尾终]/u.test(s)) tags.push("范围");
  if (/(.)不\1/u.test(s)) tags.push("反复");
  if (/(?:没|无|去|除)(.).{0,16}\1/u.test(s)) tags.push("跨字");
  if (/[翻倒转换移]/.test(s)) tags.push("移位");
  return tags;
}
function stats(log, id) {
  const seen = new Set();
  let right = 0, wrong = 0;
  for (const x of log) {
    if (!Array.isArray(x.usedIds) || !x.usedIds.includes(id) ||
        !["right","wrong"].includes(x.verdict) || x.revised) continue;
    const f = clean(x.face);
    if (!f || seen.has(f)) continue;
    seen.add(f);
    if (x.verdict === "right") right++; else wrong++;
  }
  return {right,wrong, weight: (right-wrong)/(right+wrong+4)};
}
function relevant(state, face, cat, hint, limit=3) {
  if (!state.enabled) return [];
  const f = clean(face), tags = features(f,hint);
  const scored = [], seen = new Set();
  for (const rec of state.reflections) {
    if (!rec || rec.state !== "active" || !rec.id || !clean(rec.rule) || clean(rec.face) === f) continue;
    const other = features(rec.face, rec.hint || rec.methods);
    const overlap = tags.filter(t => other.includes(t));
    const hit = hint && (rec.hint === hint || String(rec.methods || "").includes(hint));
    const words = new Set(chars(rec.face));
    const shared = [...new Set(chars(f))].filter(c => words.has(c)).length;
    if (!overlap.length && !hit && shared < 2) continue;
    const score = overlap.reduce((a,t)=>a+(/反复|跨字|范围/.test(t)?5:2),0)
      + (hit?2:0) + Math.min(2,shared/2) + (cat && clean(cat)===clean(rec.cat)?1:0)
      + 2*stats(state.log,rec.id).weight;
    scored.push({rec,score});
  }
  return scored.sort((a,b)=>b.score-a.score).filter(({rec})=>{
    const k = clean(rec.rule);
    if (seen.has(k)) return false;
    seen.add(k); return true;
  }).slice(0,Math.min(3,limit)).map(x=>x.rec);
}
function lengthOf(cat) {
  const s = clean(cat);
  const m = s.match(/^(?:打|猜)?([一二两三四五六七八九十]|\d+)字(?!谜)/);
  if (m) return m[1] === "两" ? 2 : Number(m[1]) || "〇一二三四五六七八九十".indexOf(m[1]);
  return /^(?:打一?字|字|少笔字|\d+[笔画]字)$/.test(s) ? 1 : 0;
}
function missing(face, covered) {
  const counts = new Map();
  for (const c of chars(covered)) counts.set(c,(counts.get(c)||0)+1);
  return chars(face).filter(c=>{
    if (!counts.get(c)) return true;
    counts.set(c,counts.get(c)-1); return false;
  });
}
function assess(r, p, issues) {
  const answer = String(r.answer || "").trim();
  const required = lengthOf(p.cat);
  const conflict = /无法(?:拼回|拼出|重组|扣合|构成)|不(?:符合|属[于於]?)(?:该|此|本题)?谜目|谜目.{0,14}(?:不符|不合)|缺少必要部件|不是.{1,8}用语|推不通|不能拼回/.test(
    [r.check,r.notes,r.reassembly,r.doubt].join(" "));
  const bad = !answer || r.status==="未解" || /^(?:无解|未解|不确定|未知|暂无|未给出|无答案|存疑)$/.test(answer) ||
    (required && chars(answer).length !== required) || conflict || r._salvaged ||
    issues.some(s=>/笔画不符|谜目为一字/.test(s));
  if (bad) {
    r.answer = ""; r.decision = "unresolved"; r.confidence = "存疑";
    r.notes = [r.notes,answer ? "候选未通过题规或扣合检查，已撤回。" : "暂无可核候选。"].filter(Boolean).join(" ");
    return r;
  }
  const gaps = !r.check || !r.methods.length || issues.length || !r.steps.length || !r.reassembly ||
    /存疑|低/.test(r.confidence) || r.steps.some(s=>!s.segment || !clean(p.face).includes(clean(s.segment)) ||
    !(s.detail || s.operation || s.result)) ||
    (/离合/.test(p.hint) && !/离合|拆字|增损/.test(String(r.methods)));
  r.decision = gaps ? "tentative" : "proposed";
  return r;
}
// Nonstandard splits supplement IDS. Each tuple describes a layout, never a puzzle/answer pair.
const shapes = {
  子:["了","一"],本:["木","一"],黄:["共","由"],休:["亻","木"],体:["亻","本"],
  柚:["木","由"],供:["亻","共"],明:["日","月"],林:["木","木"],信:["亻","言"],
  位:["亻","立"],音:["立","日"],相:["木","目"],杏:["木","口"],李:["木","子"]
};
function split(c,map) {
  if (shapes[c]) return shapes[c];
  const ids = map && map[c] && map[c][2];
  if (ids && /^⿰\p{Script=Han}{2}$|^⿱\p{Script=Han}{2}$/u.test(ids)) return Array.from(ids).slice(1);
  return [];
}
// Bounded search over independent positions. Unmatched repetitions stay intact.
function plans(face,map) {
  const a = chars(face), result = [];
  if (!a.length || a.length>32) return result;
  const ops = [];
  for (let i=0;i<a.length-1;i++) {
    if (!/[没无不去除]/.test(a[i])) continue;
    for (let j=0;j<a.length;j++) {
      if (j===i || j===i+1 || a[j]!==a[i+1]) continue;
      const used=[i,i+1,j];
      const desc=used.map(n=>a[n]+(n+1)).join("→");
      ops.push({used,desc});
      if (i>0 && i+2<a.length && j!==i-1 && j!==i+2) {
        const pair=split(a[i-1],map), k=pair.indexOf(a[i+2]);
        if (k>=0) ops.push({used:used.concat(i-1,i+2), extra:pair[1-k],
          desc:desc+"；"+a[i-1]+i+"−"+a[i+2]+(i+3)+"="+pair[1-k]});
      }
    }
  }
  let budget=192;
  function walk(start,used,extra,proof) {
    if (--budget<0) return;
    if (proof.length) {
      const left=a.filter((_,i)=>!used.has(i)).concat(extra);
      result.push({left, proof:proof.join("；")});
    }
    for (let i=start; i<ops.length && budget>0; i++) {
      const op=ops[i];
      if (op.used.some(n=>used.has(n))) continue;
      walk(i+1,new Set([...used,...op.used]),op.extra?extra.concat(op.extra):extra,proof.concat(op.desc));
    }
  }
  walk(0,new Set(),[],[]);
  return result.sort((x,y)=>x.left.length-y.left.length).slice(0,12);
}
function forms(word,map,depth=2) {
  let rows=[[]];
  for (const c of word) {
    const pair=split(c,map);
    const options=[[c]];
    if (depth && pair.length) options.push(...forms(pair,map,depth-1));
    rows=rows.flatMap(row=>options.map(option=>row.concat(option))).slice(0,32);
  }
  return rows;
}
function lookup(plan,words,map) {
  const pools=new Set(forms(plan.left,map,1).map(key));
  return words.slice(0,300).filter(w=>chars(w).length===2 && forms(w,map).some(r=>pools.has(key(r))));
}
function hints(p,map,items) {
  if (!/离合|拆字|增损/.test(p.hint)) return "";
  const rows=plans(p.face,map);
  if (!rows.length) return "";
  const words = new Set();
  if (/医[疗学]|生理/.test(p.cat)) {
    "血压 体温 体检 休克 抗体 黄疸 心率 肝炎 黄体 血栓 血型 贫血 白血 红斑 心肌 体液 肌肉 药物 胃炎 抗原 病毒 供氧 缺氧 体征 血清 胎盘 免疫 细胞 胰岛 骨折".split(" ").forEach(w=>words.add(w));
  }
  for (const it of items) if (p.cat && clean(it.cat)===clean(p.cat) && clean(it.face)!==clean(p.face) &&
      chars(it.answer).length===2) words.add(it.answer);
  return rows.slice(0,3).map(row=>{
    const parts=row.left.map(c=>split(c,map).join("+")||c).join("、");
    const hits=lookup(row,[...words],map);
    return row.proof+"；余"+row.left.join("")+"（"+parts+"）"+(hits.length?"；部件匹配待验："+hits.slice(0,4).join("、"):"");
  }).join("\n");
}
root.DengmiCoach={parse,features,stats,relevant,lengthOf,missing,assess,plans,lookup,hints};
})(typeof window==="undefined"?globalThis:window);
