"use strict";
/* 溪寒灯谜 · retriever */
window.DengmiCore = window.DengmiCore || {};
window.DengmiCore.retriever = function ({Coach,norm,getMap,CORE_OPS,reflectRelevant,learnLocal,Adaptive}) {
function dictHits(p, extra) {
  if (!extra || !extra.dicts || !p.cat) return "";
  var out = [], _hanziMap=getMap();
  Object.keys(extra.dicts).forEach(function (name) {
    var d = extra.dicts[name];
    if (!new RegExp(d.trigger).test(p.cat)) return;
    var faceParts = {};
    norm(p.face).split("").forEach(function (c) {
      faceParts[c] = 1;
      Coach.split(c, _hanziMap).forEach(function (x) { faceParts[x] = 1; });
    });
    var needLen = Coach.lengthOf(p.cat);
    var scored = (d.entries || []).map(function (w) {
      var score = 0;
      norm(w).split("").forEach(function (c) {
        if (faceParts[c]) score += 2;
        Coach.split(c, _hanziMap).forEach(function (x) { if (faceParts[x]) score += 1; });
      });
      if (needLen && Array.from(norm(w)).length !== needLen) score=0;
      return { w: w, score: score };
    }).filter(function (x) { return x.score >= 2; })
      .sort(function (a, b) { return b.score - a.score; }).slice(0, 5);
    if (scored.length) out.push(name + "词典候选（字形筛选）：" + scored.map(function (x) { return x.w; }).join("、"));
  });
  return out.join("\n");
}

function assistance(p,ctx,local,mode) {
  const blocks=[], rules=[], full=mode==="auto";
  const map=getMap(), f=norm(p.face);
  const state=full && learnLocal();
  const enabled=state && state.enabled;
  const glyph=Coach.lengthOf(p.cat)===1 || /离合|增损|拆字/.test(p.hint||"") || local.length;
  function add(label,value,cap) {
    if(!value) return;
    const text=Array.from(value).slice(0,cap).join("");
    blocks.push({label,text});
  }
  if (glyph) {
    add("本机候选，须核实",local.slice(0,3).map(x=>x.answer+"："+x.proof).join("\n"),190);
    add("字形计算",Coach.hanziCalc({...p,face:Array.from(f).slice(0,32).join("")},map),170);
  }
  if (full) {
    if (enabled) {
      if(glyph&&!/谐音|用典|会意|象形/.test(p.hint||"")){
        const guard=Adaptive.safeguards(state,p)[0];
        if(guard)add("已确认错例归纳",guard.text,60);
      }
      for (const r of reflectRelevant(p.face,p.cat,p.hint,2)) {
        if (!/^r[a-z0-9]{1,40}$/.test(r.id) || !r.rule || String(r.rule).length>120) continue;
        if (r.correctAnswer && String(r.rule).includes(r.correctAnswer)) continue;
        const stats=Coach.stats(state.log,r.id);
        if (stats.wrong>=2 && stats.wrong>stats.right) continue;
        rules.push(r);
        add("已审核规律","["+r.id+"] "+r.rule,170);
      }
    }
    if(glyph&&!local.length)add("类别词典",dictHits(p,ctx.extra),85);
    // Require two cues, reject same/contained clues and unreviewed case studies.
    const tags=Coach.features(f,p.hint);
    const similar=(ctx.sims||[]).find(x=>{
      const other=norm(x.face);
      if (!other || !x.answer || x.candidate || !x.explain || x.kind==="手册例谜" ||
          (x.learned && !enabled) || other.includes(f) || f.includes(other) ||
          !p.cat || norm(p.cat)!==norm(x.cat)) return false;
      const features=Coach.features(other,"");
      return x.score>=20 && tags.some(t=>features.includes(t));
    });
    if (similar) add("同类例题",similar.face+" → "+similar.answer+"，"+similar.explain,110);
    if(local.length&&/离合|增损|拆字/.test(p.hint||""))return {blocks,rules};
    const ops=(ctx.recs||[]).slice(0,2).map(r=>CORE_OPS[r.id]).filter(Boolean);
    if (ops.length) add("可试操作",ops.join("、"),90);
    const signals=(ctx.signals || []).slice(0,1).map(x=>x.words.join("/")+" → "+x.sig.op);
    const corr=(ctx.corr || []).filter(x=>norm(x.w).length>=2).slice(0,1).map(x=>x.w+" → "+x.r);
    add("线索",signals.concat(corr).join("；"),80);
  }
  return {blocks,rules};
}

return {assistance,dictHits};
};
