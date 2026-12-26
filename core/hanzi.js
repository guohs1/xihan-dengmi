"use strict";
/* 溪寒灯谜 · hanzi */
window.DengmiCore = window.DengmiCore || {};
window.DengmiCore.hanzi = function ({Knowledge,Coach,norm,strokeNeedOf}) {

const indexes = new WeakMap();
const token = "([\\p{Script=Han}]{1,4})";
const pair = pattern => new RegExp("^"+pattern.replaceAll("#",token)+"$","u");
const templates = [
  ["⿰",pair("左#右#")], ["⿱",pair("上#下#")],
  ["⿰",pair("#在左#在右")], ["⿱",pair("#在上#在下")],
  ["⿰",pair("#左#右")], ["⿱",pair("#上#下")],
  ["⿴",pair("#包围?#")], ["⿴",pair("#中有#")],
  ["+",/^([\p{Script=Han}])(?:与|和)?([\p{Script=Han}])(?:相合|相逢|相会|合一|合成一字)$/u],
  ["+",/^([\p{Script=Han}])(?:加上?|添上?|合|拼|\+)([\p{Script=Han}])$/u],
  ["-",/^([\p{Script=Han}])(?:去掉?|减去?|脱去?|没有|少了?|无|失去|−|-)([\p{Script=Han}])$/u]
];
function parse(p) {
  const f=norm(p.face);
  if (!/^(?:打|猜)?(?:一?字|字谜|少笔字|[零一二三四五六七八九十\d]+[笔画]字)$/.test(norm(p.cat)) ||
      (p.hint && /谐音|会意|用典|象形|谜格/.test(p.hint)) || f.length>32) return null;
  const double=/^(\p{Script=Han})(?:去掉?|减去?|脱去)(\p{Script=Han})(\p{Script=Han})(?:去掉?|减去?|脱去)(\p{Script=Han})(?:(上下|左右|内外)(?:排好|组合|拼合|相合)?)?$/u.exec(f);
  if(double)return {op:"double",a:double[1],b:double[2],c:double[3],d:double[4],order:double[5]};
  for (const [op,re] of templates) {
    const m=re.exec(f);
    if (m) return {op,a:m[1],b:m[2]};
  }
  const change=/^(\p{Script=Han})(?:去掉?|减去?|脱去?)(\p{Script=Han})(?:再|又|后)?(?:添上?|加上?|换成?)(\p{Script=Han})$/u.exec(f);
  if (change) return {op:"swap",a:change[1],b:change[2],into:change[3]};
  const pos=/^(\p{Script=Han})(?:的)?(左边|右边|上面|下面|里面|中间)(?:有|是|藏着?|放个?|站着?)?(\p{Script=Han})$/u.exec(f);
  if (pos) {
    const first=/左|上/.test(pos[2]);
    const op=/左|右/.test(pos[2])?"⿰":/上|下/.test(pos[2])?"⿱":"⿴";
    return {op,a:first?pos[3]:pos[1],b:first?pos[1]:pos[3]};
  }
  const twice=/^两(?:个)?(\p{Script=Han})(并排|并列|上下叠放|相叠)$/u.exec(f);
  if (twice) return {op:twice[2].includes("叠")?"⿱":"⿰",a:twice[1],b:twice[1]};
  return null;
}
function structure(c,map) {
  const ids=map?.[c]?.[2] || "";
  return /^[⿰⿱⿴]\p{Script=Han}{2}$/u.test(ids) ? Array.from(ids) : [];
}
function index(map) {
  if (indexes.has(map)) return indexes.get(map);
  const byParts=new Map();
  for (const c of Object.keys(map)) {
    const [op,a,b]=structure(c,map);
    if (!op || !map[c][4]) continue;
    const key=op+a+b;
    if (!byParts.has(key)) byParts.set(key,[]);
    byParts.get(key).push(c);
  }
  indexes.set(map,byParts);
  return byParts;
}
function solve(p,map,extra,rules=[],useTopics=true) {
  const found=new Map(), f=norm(p.face), n=Coach.lengthOf(p.cat), strokes=strokeNeedOf(p.cat);
  if (!f || Array.from(f).length>32) return [];
  function add(answer,proof,ruleId="") {
    if (!answer || (n && Array.from(answer).length!==n) || Array.from(answer).some(c=>f.includes(c))) return;
    if (strokes && map?.[answer]?.[4]!==strokes) return;
    if (!found.has(answer)) found.set(answer,{answer,proof,ruleId});
  }
  const t=parse(p);
  if (t && map) {
    const {op,a,b}=t;
    if(op==="double"){
      const x=Coach.subtract(a,b,map), y=Coach.subtract(t.c,t.d,map);
      if(!x||!y)return [];
      const layouts=t.order?[{"上下":"⿱","左右":"⿰","内外":"⿴"}[t.order]]:["⿱","⿰","⿴"];
      for(const layout of layouts){
        const pairs=t.order?(t.order==="内外"?[[y,x]]:[[x,y]]):[[x,y],[y,x]];
        for(const parts of pairs){
          const ids=layout+parts.join("");
          for(const c of index(map).get(ids)||[])add(c,a+"去"+b+"得"+x+"，"+t.c+"去"+t.d+"得"+y+"，"+ids+"＝"+c);
        }
      }
    }else if (op==="swap") {
      const [layout,x,y]=structure(a,map);
      if (layout && (x===b || y===b)) {
        const parts=new Set();
        if (x===b) parts.add(layout+t.into+y);
        if (y===b) parts.add(layout+x+t.into);
        for (const ids of parts) for (const c of index(map).get(ids)||[])
          add(c,a+"（"+layout+x+y+"）去 "+b+"，换入 "+t.into+" 得 "+ids+"，即 "+c);
      }
    } else if (op==="-") {
      const [,x,y]=structure(a,map);
      const c=x===b?y:y===b?x:Coach.subtract(a,b,map);
      if (c && map[c]?.[4]) add(c,a+" 减 "+b+"，余 "+c);
    } else {
      const idx=index(map);
      function join(layout,x,y,via) {
        for (const c of idx.get(layout+x+y) || []) {
          const where={"⿰":"左、右","⿱":"上、下","⿴":"外、内"}[layout];
          add(c,(via?via.from+" 取 "+via.to+"，":"")+where+"取 "+x+"、"+y+"，合成 "+c,via?.id);
        }
      }
      if (op==="+") {
        for (const layout of ["⿰","⿱","⿴"]) {
          join(layout,a,b);
          if(a!==b) join(layout,b,a);
        }
      } else {
        join(op,a,b);
        for (const r of rules) {
          if (!r.active || r.op!==op || r.from!==(r.side===0?a:b)) continue;
          join(op,r.side===0?r.to:a,r.side===1?r.to:b,r);
        }
      }
    }
  }
  if(useTopics)for(const item of Knowledge.calculate(p,map))add(item.answer,item.proof);
  if (n===2 && /离合|拆字|增损/.test(p.hint) && !Knowledge.gridOf(p) &&
      (useTopics || !Knowledge.domain(p).length)) {
    const dicts=Knowledge.groups(p,extra);
    const words=dicts.flatMap(([,d])=>d.entries || []).filter(w=>Array.from(w).length===2);
    if (words.length) for (const row of Coach.plans(p.face,map)) {
      for (const w of Coach.lookup(row,words,map)) {
        const shape=c=>Coach.split(c,map).join("+")||c;
        const source=dicts.filter(([,d])=>d.entries.includes(w)).map(([name])=>name).join("、");
        const available=row.left.flatMap(c=>Coach.split(c,map).length?Coach.split(c,map):[c]);
        function explain(c) {
          const parts=Coach.split(c,map);
          if (!parts.length) return c;
          return c+"（"+parts.map(x=>available.includes(x)?x:shape(x)).join("、")+"）";
        }
        add(w,row.proof+"；余 "+row.left.map(shape).join("、")+"。"+source+"词典匹配 "+
          Array.from(w,explain).join("、")+"，须核实共笔与词义");
      }
    }
  }
  return [...found.values()];
}

return {parse,structure,solve};
};
