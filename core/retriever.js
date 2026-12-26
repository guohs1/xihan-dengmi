"use strict";
/* 溪寒灯谜 · retriever */
window.DengmiCore = window.DengmiCore || {};
window.DengmiCore.retriever = function ({Transfer,Knowledge,Coach,norm,getMap,CORE_OPS,reflectRelevant,learnLocal,Adaptive}) {
function dictHits(p, extra) {
  if (!p.cat || !/离合|拆字|增损|拼合/.test(p.hint||"") || Knowledge.gridOf(p)) return "";
  const map=getMap(), face=norm(p.face), n=Coach.lengthOf(p.cat);
  if(!map||!face||Array.from(face).length>32)return "";
  const available=Array.from(face).flatMap(c=>[c,...Coach.split(c,map)]);
  const out=[];
  for(const [name,d] of Knowledge.groups(p,extra)){
    for(const word of d.entries||[]){
      const letters=Array.from(word);
      if(letters.length>4 || (n&&letters.length!==n) || letters.some(c=>face.includes(c)))continue;
      const pieces=letters.map(c=>Coach.split(c,map));
      const pool=available.slice(), hits=[];
      for(const pair of pieces){
        const before=hits.length;
        for(const part of pair){
          const i=pool.indexOf(part);
          if(i>=0)hits.push(...pool.splice(i,1));
        }
        if(before===hits.length){hits.length=0;break;}
      }
      if(new Set(hits).size<2||hits.length<pieces.flat().length*0.7)continue;
      out.push({word,name,score:hits.length/pieces.flat().length});
    }
  }
  const best=out.sort((a,b)=>b.score-a.score).slice(0,3);
  return best.length?"部件近似，待核实："+best.map(x=>x.word+"（"+x.name+"）").join("、"):"";
}

function assistance(p,ctx,local,mode) {
  if(ctx?.retrievalOff)return {blocks:[],rules:[]};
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
    if(!(full&&local.length&&(Knowledge.domain(p).length||local.some(x=>x.learnedTerm))))add("字形计算",Coach.hanziCalc({...p,face:Array.from(f).slice(0,32).join("")},map),170);
  }
  if (full) {
    if (enabled) {
      const hints=Transfer.hints(p,state,ctx?.excludeBatch);
      if(hints.length)add("跨题规律，须核实",hints.join("；"),90);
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
    const refs=Knowledge.references(p,map);
    if(refs.length)add("按题检索的知识线索",refs.join("；"),115);
    else if(glyph&&!local.length)add("类别词典",dictHits(p,ctx.extra),85);
    if(refs.length || local.some(x=>x.learnedTerm) || (local.length && Knowledge.domain(p).length))return {blocks,rules};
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
