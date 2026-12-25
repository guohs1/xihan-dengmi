"use strict";
/* Validate supported operations. A missing decomposition is not proof of an error. */
window.DengmiCore = window.DengmiCore || {};
window.DengmiCore.evidence = function ({Coach,Hanzi,norm,getMap}) {
const basic={横:"一",竖:"丨",撇:"丿",捺:"㇏",点:"丶",提:"㇀",一:"一",丨:"丨",丿:"丿",丶:"丶"};
const sizes={一:1,丨:1,丿:1,丶:1,"㇏":1,"㇀":1,亻:2,扌:3,氵:3,忄:3,讠:2,纟:3,钅:5,饣:3,犭:3,礻:4,衤:5,艹:3,阝:2,灬:4};
const quoted=/[「」『』“”‘’"'\s]/gu;
const cut=/(\p{Script=Han})(?:字)?(?:去掉?|减去?|删去?|移去|失去|拿掉|脱去|[−-])(?:一条|一笔|中间的?|中|一(?=[横竖撇捺点提]))?([\p{Script=Han}])(?:后)?[，,]?(?:剩下|剩|余下|余|得|成|变为|为|[=＝→])(\p{Script=Han})/gu;
const merge=/(\p{Script=Han})[+＋](\p{Script=Han})(?:[=＝→]|合成|组成|得)(\p{Script=Han})/gu;
const misplaced=/(\p{Script=Han})(?:字)?的?(左|右|上|下)(?:部|半|边|面|侧)(?:分|偏旁)?(?:是|为|取)(\p{Script=Han})/gu;
const residue=/弃件|暂作弃|去向.{0,5}(?:未|不)(?:完全)?(?:交代|说明|明)|未解余件|剩余.{0,4}(?:不用|不取|无法)|无依据(?:去掉|舍去)|无法安放/;
const eq=(a,b)=>a.slice().sort().join("")===b.slice().sort().join("");
function glyph(p,r){
  return !/谐音|会意|用典|象形|谜格/.test(p.hint||"") &&
    !!(Hanzi.parse(p)||/离合|拆字|增损|字形|减字|拼合/.test([p.hint,...[].concat(r.methods||[])].join(" ")));
}
function inspect(r,p){
  const map=getMap(),answer=norm(r.answer);
  const issues=[],facts=[],types=new Set();
  const add=(type,s)=>{types.add(type);if(!issues.includes(s)&&issues.length<6)issues.push(s)};
  const result=()=>({issues,facts,types:[...types],blocked:types.has("invalid")});
  if(!map||!answer||!glyph(p,r))return result();
  const steps=Array.isArray(r.steps)?r.steps:[];
  const text=steps.slice(0,40).map(s=>[s.operation,s.detail,s.result].filter(Boolean).join("；"))
    .concat(r.reassembly||"").join("；").slice(0,6000).replace(quoted,"");
  if(residue.test(text+"；"+String(r.check||"")))add("unused","解析自述有未交代的剩余部件");
  const size=c=>sizes[c]||map[c]?.[4];
  if(/凭空添|无依据加|额外借用|另借[一二三]笔|无提示(?:加|添)|另加一笔[，,]?(?:无|未)/.test(text))
    add("extra","解析出现没有题面依据的新增部件或笔画");
  const shape=Hanzi.parse(p);
  if(shape){
    const candidates=Hanzi.solve(p,map,{});
    if(candidates.some(c=>c.answer===answer)){
      facts.push("已核对谜面指定的字形操作");
      if(candidates.length>1)add("ambiguous","同一拆法有多个合字，须核实方位或其他限定");
    }
    else if(candidates.length)add("layout","候选与谜面明确的字形操作冲突，须另证别解");
  }
  const alternative=/共笔|借笔|移笔|变形|转向|旋转|倒置|异体|繁体|象形/.test(text.replace(/(?:无|没有|未|不涉及|无需)共笔/g,"")+" "+p.hint);
  if(!alternative){
    const claims=text.split(/[。；]/).filter(s=>!/(?:不可能|不成立|不应|不可|错误示例|不能|并非)/.test(s)).join("；");
    for(const [,a,b,c] of claims.matchAll(cut)){
      const part=basic[b]||b;
      const left=Coach.subtract(a,part,map);
      const diff=size(a)&&size(part)&&size(c)?size(a)-size(part)-size(c):null;
      const label=a+"−"+b+"＝"+c;
      if(left===c)continue;
      if(left&&basic[b]&&left!==c&&size(a)===size(c)+1&&!Coach.split(a,map).includes(part))add("unverified",label+" 存在其他减笔法，需核对");
      else if(left)add("invalid",label+" 不成立，按部件相减余「"+left+"」");
      else if(diff!==null&&diff!==0&&basic[b])add("invalid",label+" 笔画数不守恒（"+size(a)+"−1≠"+size(c)+"）");
      else if(diff!==null&&diff!==0)add("unverified",label+" 减笔数量不符，需说明变形或共笔");
      else add("unverified",label+" 缺少可核对的减笔依据");
    }
    for(const [s,a,b,c] of claims.matchAll(merge)){
      const parts=Coach.split(c,map);
      if(eq(parts,[a,b])||eq(Hanzi.structure(c,map).slice(1),[a,b]))continue;
      if(parts.length===2&&!eq(parts,[a,b])&&size(a)&&size(b)&&size(c)&&size(a)+size(b)===size(c))
        add("unverified",s+" 与字库的直接拆分不同，请核实其他拆法");
      if(size(a)&&size(b)&&size(c)&&size(a)+size(b)!==size(c))
        add("unverified",s+" 合并笔画数不符，需说明变形或共笔");
    }
    for(const [,a,side,b] of claims.matchAll(misplaced)){
      const [op,x,y]=Hanzi.structure(a,map);
      if(!["⿰","⿱"].includes(op)||![x,y].includes(b))continue;
      const sides=op==="⿰"?"左右":"上下";
      if(!sides.includes(side)||(side===sides[0]?x:y)!==b)add("layout",a+" 的部件「"+b+"」方位不符");
    }
  }
  if(!alternative&&Array.from(answer).length===2&&Array.from(norm(p.face)).length<=32){
    const plans=Coach.plans(p.face,map);
    const hit=plans.find(plan=>Coach.lookup(plan,[answer],map).length);
    if(hit)facts.push("已核对抵消与部件数量："+hit.proof+"，余 "+hit.left.join("、")+" 可重组为「"+answer+"」");
    else if(plans.length&&plans[0].left.length<=4)
      add("inventory","按可识别的抵消方式，余料与谜底未完整对应，需说明其他拆法");
  }
  return result();
}

// Compare evidence tiers, not confidence alone. Never use local candidates as model replies.
function grade(r,p,solveIssues,e=inspect(r,p)) {
  const issues=solveIssues(r,p,e);
  const fields=!!(r.steps?.length&&r.methods?.length&&r.check&&r.reassembly)&&r.steps.every(s=>s.segment&&norm(p.face).includes(norm(s.segment))&&(s.detail||s.operation||s.result));
  const reliable=e.facts.length>0&&fields&&!issues.length;
  const blocked=e.blocked||!r.answer||r.decision==="unresolved";
  const tier=blocked?0:reliable?4:r.decision==="proposed"&&!issues.length?3:!issues.length&&fields?2:1;
  return {...e,issues,tier,blocked};
}
function decide(rows){
  const ordered=rows.filter(x=>x.entry.tier>0).sort((a,b)=>
    b.entry.tier-a.entry.tier||a.entry.issues.length-b.entry.issues.length||
    Number(b.r.decision==="proposed")-Number(a.r.decision==="proposed"));
  const winner=ordered[0];
  const tied=winner&&ordered.some(x=>x.entry.tier===winner.entry.tier&&
    x.entry.issues.length===winner.entry.issues.length&&norm(x.r.answer)!==norm(winner.r.answer));
  for(const row of rows){
    const e=row.entry;
    e.reason=!e.tier?(e.issues[0]||"无有效候选"):
      row===winner?(tied?"证据相当，保留分歧":e.facts[0]||e.issues[0]||"通过现有校验"):
      norm(row.r.answer)===norm(winner.r.answer)?"同一谜底，保留较完整的解析":
      tied&&e.tier===winner.entry.tier?"证据相当，待核实":e.issues[0]||"其他候选有更完整的可核依据";
  }
  return {winner,tied:!!tied};
}
return {inspect,grade,decide};
};