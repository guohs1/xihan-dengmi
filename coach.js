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
  if (/[首初先始前尾末终后]/.test(s) || /(?:字头|头字|开头|头上|上头|下头|村头|街头|苗头|捕头|头尾)/.test(s)) tags.push("取位"); /* 头单字不无条件触发取首笔 */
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
  位:["亻","立"],音:["立","日"],相:["木","目"],杏:["木","口"],李:["木","子"],
  码:["石","马"],问:["门","口"],闲:["门","木"],困:["囗","木"],回:["囗","口"],
  重:["千","里"],寻:["彐","寸"],韭:["非","一"],告:["牛","口"],吵:["口","少"],
  听:["口","斤"],清:["氵","青"],晴:["日","青"],江:["氵","工"],河:["氵","可"],
  湖:["氵","胡"],想:["相","心"],情:["忄","青"],快:["忄","夬"],怕:["忄","白"],
  打:["扌","丁"],把:["扌","巴"],话:["讠","舌"],说:["讠","兑"],钱:["钅","戋"],
  饭:["饣","反"],狗:["犭","句"],神:["礻","申"],被:["衤","皮"],秋:["禾","火"],
  灯:["火","丁"],刀:["丿","𠂉"],分:["八","刀"],公:["八","厶"],孙:["子","小"]
};
/* 部件变形：只在偏旁位置语境成立，不因单字出现无条件推荐 */
const DEFORM = {心:"忄（左偏旁）",水:"氵（左偏旁）",人:"亻（左偏旁）",手:"扌（左偏旁）",
  言:"讠（左偏旁）",金:"钅（左偏旁）",食:"饣（左偏旁）",犬:"犭（左偏旁）",示:"礻（左偏旁）",
  衣:"衤（左偏旁）",火:"灬（底）/火旁（左）",刀:"刂（右偏旁）",邑:"阝（右偏旁）",阜:"阝（左偏旁）"};
/* 嵌入/包含：外框中嵌内件，共笔借笔须另行说明 */
const EMBED = {黄:["共","由"],问:["门","口"],闲:["门","木"],困:["囗","木"],回:["囗","口"],
  国:["囗","玉"],园:["囗","元"],因:["囗","大"],日:["口","一"]};
/* 多音字常用表（手工维护；全量多音数据源缺失，见 HANZI-DB.md） */
const POLY = {行:"xíng/háng",长:"cháng/zhǎng",乐:"lè/yuè",重:"zhòng/chóng",还:"hái/huán",
  都:"dōu/dū",为:"wéi/wèi",发:"fā/fà",干:"gān/gàn",中:"zhōng/zhòng",相:"xiāng/xiàng",
  着:"zhe/zháo/zhuó",得:"dé/de/děi",空:"kōng/kòng",少:"shǎo/shào",好:"hǎo/hào",
  教:"jiāo/jiào",觉:"jué/jiào",调:"tiáo/diào",解:"jiě/jiè/xiè",系:"xì/jì",
  薄:"báo/bó",泊:"bó/pō",盛:"shèng/chéng",藏:"cáng/zàng",参:"cān/shēn/cēn",
  差:"chā/chà/chāi/cī",单:"dān/shàn/chán",曾:"céng/zēng",供:"gōng/gòng",挑:"tiāo/tiǎo",
  塞:"sāi/sài/sè",铺:"pū/pù",散:"sàn/sǎn",处:"chǔ/chù",分:"fēn/fèn",当:"dāng/dàng",
  应:"yīng/yìng",难:"nán/nàn",弹:"tán/dàn",看:"kàn/kān",量:"liáng/liàng",兴:"xīng/xìng",
  折:"zhé/shé",划:"huá/huà",圈:"quān/juàn",扇:"shàn/shān",模:"mó/mú",宿:"sù/xiǔ",
  脉:"mài/mò",佛:"fó/fú",仔:"zǐ/zǎi",载:"zài/zǎi",转:"zhuǎn/zhuàn",坊:"fāng/fáng",
  壳:"ké/qiào",仇:"chóu/qiú",劲:"jìn/jìng",泊2:"",朝:"cháo/zhāo",薄2:""};
delete POLY["泊2"]; delete POLY["薄2"];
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
function idsParts(c,map){
  const ids = map && map[c] && map[c][2];
  if(!ids) return [];
  return Array.from(ids).filter(x=>!"⿰⿱⿲⿳⿴⿵⿶⿷⿸⿹⿺⿻？?".includes(x));
}
function subtract(c,part,map){
  const pair = split(c,map);
  if(pair.length===2 && pair.includes(part)) return pair[0]===part?pair[1]:pair[0];
  const parts = idsParts(c,map);
  if(parts.length===2 && parts.includes(part)) return parts[0]===part?parts[1]:parts[0];
  return "";
}
let _combineCache = new WeakMap();
function combineIndex(map){
  if(!map) return {};
  if(_combineCache.has(map)) return _combineCache.get(map);
  const idx = {};
  for(const c in shapes) idx[key(shapes[c])] = c;
  for(const c in EMBED) idx[key(EMBED[c])] = c;
  for(const c in map){
    const pair = split(c,map);
    if(pair.length===2 && !idx[key(pair)]) idx[key(pair)] = c;
  }
  _combineCache.set(map,idx);
  return idx;
}
function combine(a,b,map){
  const idx = combineIndex(map);
  return idx[key([a,b])] || "";
}
function contains(c,part,map){
  return split(c,map).includes(part) || idsParts(c,map).includes(part) ||
    (EMBED[c]||[]).includes(part);
}
/* 程序直接计算字形增损/嵌入/跨字组合，只输出结果行，不整段发模型 */
function hanziCalc(p,map){
  if(!map) return "";
  const a = [...new Set(chars(p.face))], lines = [], pool = [];
  for(const c of a){
    const pair = split(c,map);
    if(pair.length===2){
      lines.push(c+"−"+pair[0]+"="+pair[1]+"；"+c+"−"+pair[1]+"="+pair[0]);
      pool.push(pair[0],pair[1]);
    }
    if(EMBED[c]) lines.push(EMBED[c][0]+"中嵌"+EMBED[c][1]+"="+c);
    if(POLY[c]) lines.push(c+"多音"+POLY[c]);
    pool.push(c);
  }
  const seen = new Set(), combos = [];
  const uniq = [...new Set(pool)];
  for(let i=0;i<uniq.length;i++) for(let j=0;j<uniq.length;j++){
    if(i===j) continue;
    const r = combine(uniq[i],uniq[j],map);
    if(r && !a.includes(r) && !seen.has(r)){
      seen.add(r);
      const emb = EMBED[r] && EMBED[r].includes(uniq[i]) && EMBED[r].includes(uniq[j]);
      combos.push(emb ? EMBED[r][0]+"中嵌"+EMBED[r][1]+"="+r : uniq[i]+"+"+uniq[j]+"="+r);
    }
  }
  return lines.slice(0,5).concat(combos.length?["跨字组合候选："+combos.slice(0,8).join("；")]:[]).join("\n");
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
root.DengmiCoach={parse,features,stats,relevant,lengthOf,missing,assess,plans,lookup,hints,split,subtract,combine,contains,hanziCalc,DEFORM,POLY,EMBED,shapes};
})(typeof window==="undefined"?globalThis:window);
