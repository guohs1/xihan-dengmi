"use strict";
// Only the named domain is opened. A match is a clue, never an accepted answer.
window.DengmiCore = window.DengmiCore || {};
window.DengmiCore.knowledge = function ({Coach,norm,grids}) {
const lex=window.DengmiCore.lexicon();
const {elements,symbols,seasons,heroes,kingdom,poets}=lex;
const names=rows=>rows.map(row=>row[0]);
const aliasMap=new Map(lex.aliases.map(([n,...a])=>[n,a]));
const details={
  "化学元素":elements, "节气":seasons,
  "水浒人物":names(heroes), "水浒绰号":heroes.map(r=>r[1]), "梁山星号":heroes.map(r=>r[2]),
  "三国人物":names(kingdom), "三国表字":kingdom.map(r=>r[1]),
  "唐代作者":poets.filter(r=>r[0]==="唐").map(r=>r[1]),
  "宋代作者":poets.filter(r=>r[0]==="宋").map(r=>r[1]),
  "华人数学家":lex.mathematicians, "外国数学家":lex.foreignMath,
  "数学":lex.maths, "物理":lex.physics, "化学":lex.chemistry
};
const layouts=new Map();
for(const group of grids?.classes||[])for(const s of group.grids){
  const m=/^([^()]+)\((.+)\)$/.exec(s);
  if(m)layouts.set(m[1].endsWith("谜")?m[1]:m[1]+"格",m[2]);
}
const otherNames=new Map([["乙上格","调首格"],["掉首格","调首格"],["乙下格","调尾格"],
  ["掉尾格","调尾格"],["乙中格","蕉心格"]]);
const allNames=[...layouts.keys(),...otherNames.keys()].sort((a,b)=>b.length-a.length);
function gridOf(p){
  const s=(p.cat||"")+" "+(p.hint||"");
  const found=allNames.find(g=>s.includes(g)||g.endsWith("格")&&g.slice(0,-1)===p.hint);
  return otherNames.get(found)||found;
}
function domain(p){
  const cat=norm(p.cat).replace(/[《》]/g,"");
  if(/篇名|诗句|名句|诗名|词牌|作品|书名|标题|地名|歇后语|俗语|成语|台词|歌名|剧名/.test(cat))return [];
  if(/(?:水浒|水滸|梁山|泊人|泊将)/.test(cat))
    return [/绰号|外号|诨号/.test(cat)?"水浒绰号":/星号|星名/.test(cat)?"梁山星号":"水浒人物"];
  if(/三国|三國/.test(cat))return [/(表字|人物的?字|人之字|人字)(?:一|1|$)/.test(cat)?"三国表字":"三国人物"];
  if(/(?:唐宋|唐|宋|古)代?(?:诗人|文人|诗词人|文学家|作家)|宋代?词人|^(?:打|猜)?(?:[二三两23]字)?诗人/.test(cat)){
    if(/唐/.test(cat)&&!/宋/.test(cat))return ["唐代作者"];
    if(/宋/.test(cat)&&!/唐/.test(cat))return ["宋代作者"];
    return ["唐代作者","宋代作者"];
  }
  if(/数学家/.test(cat)){
    if(/外国|国外|西方|外籍/.test(cat))return ["外国数学家"];
    if(/中国|我国|华人|国内/.test(cat))return ["华人数学家"];
    return ["华人数学家","外国数学家"];
  }
  if(/节气/.test(cat))return ["节气"];
  if(/化学元素|^(?:打|猜)?(?:一|1|一字|1字)?元素(?:名|名称|符号)?(?:一|1)?$/.test(cat))return ["化学元素"];
  if(/学家|科学家|人物|人名|奖|符号|单位|仪器名|学者|作者|院士|著作/.test(cat))return [];
  if(/物理/.test(cat))return ["物理"];
  if(/化学/.test(cat))return ["化学"];
  if(/数学/.test(cat))return ["数学"];
  return [];
}
function groups(p,extra){
  const selected=domain(p);
  if(selected.length)return selected.map(k=>[k,{entries:details[k]}]);
  // Unscoped legacy examples include titles and multi-answer strings. Don't use them as a people index.
  return Object.entries(extra?.dicts||{}).filter(([k,d])=>
    !["历史人物","数学家","物理","化学"].includes(k)&&new RegExp(d.trigger).test(p.cat||""));
}
function serial(s){
  if(/^[1-9]\d?$/.test(s))return Number(s);
  const digits="零一二三四五六七八九";
  if(s.length===1 && s!=="十")return digits.indexOf(s);
  const m=/^(二?)十([一二三四五六七八九]?)$/.exec(s);
  return m?(m[1]?20:10)+digits.indexOf(m[2]||"零"):-1;
}
function references(p,map){
  const cat=norm(p.cat), face=norm(p.face), grid=gridOf(p), selected=domain(p), notes=[];
  if(grid)notes.push(grid+"："+layouts.get(grid)+"。先保留原底，再写变读。");
  if(!face || face.length>100 || !selected.length)return notes;
  const hits=[];
  const match=(words,detail)=>{
    for(const word of words){
      if(word.length>=2 && face.includes(word)){hits.push({word,detail});break;}
    }
  };
  const exact=String(p.face||"").normalize("NFKC").replace(/\s/g,"");
  for(const type of selected){
    for(const row of lex.relations[type]||[]){
      const key=row.find(w=>w===exact)||row.find(w=>/^\p{Script=Han}{2,}$/u.test(w)&&face.includes(w));
      if(!key)continue;
      const label=type==="物理"?"物理量与单位":type==="化学"?"化学名称与式":type==="数学"?"数学关联":"人物与相关线索";
      hits.push({word:key,detail:label+" "+row.join(" / ")});
    }
    if(/水浒|梁山/.test(type)){
      for(const [name,nick,star] of heroes){
        const alts=aliasMap.get(name)||[];
        const keys=[nick,star,name,...alts];
        const via=alts.find(a=>face.includes(a));
        match(keys,"《水浒传》"+star+" · "+nick+" · "+name+(via?"（"+via+"）":""));
      }
    }else if(/三国/.test(type)){
      for(const [name,...zi] of kingdom)match([name,...zi],"三国人物 "+name+"，字"+zi.join("／"));
    }else if(/代作者/.test(type)){
      for(const [era,name,...keys] of poets){
        if(!type.startsWith(era))continue;
        const via=keys.find(a=>face.includes(a));
        match([name,...keys],era+"代 "+name+"，字、号或称谓有"+(via||keys.slice(0,2).join("、")));
      }
    }else if(type==="节气"){
      const pos=/^(?:从立春算起)?第([一二三四五六七八九十\d]+)个?(?:节气)?$/.exec(face);
      let i=pos?serial(pos[1])-1:-1;
      for(const [j,s] of seasons.entries()){
        if(!face.includes(s))continue;
        if(face===s+"之后"||face===s+"后一个节气"||face===s+"下一节气")i=(j+1)%24;
        else if(face===s+"之前"||face===s+"前一个节气"||face===s+"上一节气")i=(j+23)%24;
      }
      if(seasons[i])notes.push("以立春起算，第"+(i+1)+"个节气为"+seasons[i]+"。");
    }else if(type==="化学元素"){
      const m=/^(?:原子序数(?:为|是)?|第)?([1-9]\d{0,2})(?:号)?(?:元素)?$/.exec(face);
      const sym=/^(?:元素符号(?:为|是)?)?([A-Z][a-z]?)$/.exec(face);
      const i=m?Number(m[1])-1:sym?symbols.indexOf(sym[1]):elements.indexOf(face);
      if(elements[i])notes.push("原子序数 "+(i+1)+"，元素 "+elements[i]+"，符号 "+symbols[i]+"。");
    }
  }
  // Keep the longest clue first. E.g. 小李广 should not activate unrelated partial names.
  const kept=[];
  for(const hit of hits.sort((a,b)=>b.word.length-a.word.length)){
    if(kept.some(w=>w!==hit.word&&w.includes(hit.word)))continue;
    notes.push(hit.detail);kept.push(hit.word);
    if(kept.length===2)break;
  }
  if(!hits.length && ((!grid&&/谐音|同音/.test(p.hint))||grid==="梨花格") && !/符号/.test(cat)){
    const sounds=soundMatches(face,cat,selected.flatMap(k=>details[k]),map);
    if(sounds.length)notes.push("逐字同音同调候选："+sounds.slice(0,3).join("、")+"。核对多音字语境。");
  }
  return [...new Set(notes)].slice(0,3);
}

function soundMatches(face,cat,words,map){
    const readings=c=>new Set([map?.[c]?.[1],Coach.POLY[c]].join("/").normalize("NFC").replaceAll("ɡ","g").split(/[\s,，/]+/).filter(Boolean));
    const src=Array.from(face,readings), n=Coach.lengthOf(cat);
    if(src.length>=2 && src.length<=5 && (!n||n===src.length) && src.every(s=>s.size)){
      return words.filter(w=>Array.from(w).length===src.length &&
        Array.from(w).every((c,i)=>!face.includes(c)&&Array.from(readings(c)).some(y=>src[i].has(y))));

    }
    return [];
}

// Exact multiset matching. Each occurrence is consumed once. Do not guess a missing IDS.
const sig=arr=>[...arr].sort().join("");
function piece(c,map){
  const ids=map?.[c]?.[2];
  return ids && /^[⿰⿱]\p{Script=Han}{2}$/u.test(ids)?Array.from(ids).slice(1):null;
}
function inventory(p,map,extraDomain=false){
  const face=norm(p.face);
  if(!map || face.length>24 || (!extraDomain&&!domain(p).length) || gridOf(p) || /谐音|同音|会意|用典|象形|字谜格|方位/.test(p.hint)||/符号/.test(p.cat))return;
  // A group with a shared command, e.g. 去…头, 脱…始. Keep any literal outside the group.
  const m=/^(\p{Script=Han}{0,2}?)(?:各去|同去|去掉|脱去|去|脱|削)(\p{Script=Han}{2,5}?)(?:之|的)?(头|首|始|尾|末)(?:化|重组|组合|合成|合一|相合|成)?$/u.exec(face);
  if(m){
    const left=Array.from(m[1]), steps=[];
    const keep=/头|首|始/.test(m[3])?1:0;
    for(const c of m[2]){
      const pair=piece(c,map);
      if(!pair)return;
      left.push(pair[keep]);
      steps.push(c+"去"+pair[1-keep]+"余"+pair[keep]);
    }
    return {left,why:steps.join("、")+(m[1]?"，保留"+m[1]:""),cut:true};
  }
  if(/离合|拆字|拼合|组字/.test(p.hint)&&/^\p{Script=Han}{2,8}$/u.test(face))
    return {left:Array.from(face),why:"取全部字料",cut:false};
}
function assembly(word,left,map){
  const parts=Array.from(word,c=>piece(c,map));
  if(parts.some(x=>!x)||sig(parts.flat())!==sig(left))return "";
  return Array.from(word,(c,i)=>parts[i].join("+")+"＝"+c).join("、");
}
function calculate(p,map){
  const items=[], plan=inventory(p,map);
  if(!plan)return items;
  const n=Coach.lengthOf(p.cat), face=norm(p.face);
  for(const name of domain(p)){
    for(const word of details[name]){
      const letters=Array.from(word);
      if(letters.length*2!==plan.left.length || n && letters.length!==n || letters.some(c=>face.includes(c)))continue;
      const proof=assembly(word,plan.left,map);
      if(proof)items.push({answer:word,proof:plan.why+"。"+proof+"（"+name+"，须核实词义）"});
    }
  }
  return items;
}
// Advisory only. Category membership or a correct transposition alone is not proof of the answer.
function reading(g,answer){
  const a=Array.from(answer), n=a.length;
  const swap=(i,j)=>{[a[i],a[j]]=[a[j],a[i]];return a.join("")};
  switch(g){
    case "秋千格":return n===2?swap(0,1):"";
    case "卷帘格":return n>=3?a.reverse().join(""):"";
    case "上楼格":return n>=3?a[n-1]+a.slice(0,-1).join(""):"";
    case "下楼格":return n>=3?a.slice(1).join("")+a[0]:"";
    case "上下楼格":return n>=3?swap(0,n-1):"";
    case "调首格":return n>=3?swap(0,1):"";
    case "调尾格":return n>=3?swap(n-2,n-1):"";
    case "蕉心格":return n>=4 && n%2===0?swap(n/2-1,n/2):"";
    case "双钩格":return n===4?a.slice(2).concat(a.slice(0,2)).join(""):"";
    case "脱帽格":return n>=2?a.slice(1).join(""):"";
    case "脱靴格":return n>=2?a.slice(0,-1).join(""):"";
    case "解带格":if(n<3||n%2===0)return "";a.splice((n-1)/2,1);return a.join("");
  }
}
function audit(p,r,map){
  const answer=norm(r.answer), notes=[];
  if(!answer)return notes;
  const g=gridOf(p), types=domain(p);
  if(g){
    const expect=reading(g,answer);
    const report=[r.grid,r.reassembly,r.check,...(Array.isArray(r.steps)?r.steps:[]).map(t=>t.detail)].join(" ");
    const declared=gridOf({hint:r.grid});
    if(declared && declared!==g)notes.push("所报谜格与指定的"+g+"不符");
    if(expect==="")notes.push(g+"的字数条件未满足，请核实");
    else if(expect && !report.split(/\s+/).some(s=>norm(s).includes(expect)))
      notes.push(g+"应核对变读「"+expect+"」与谜面的关系");
    else if(!expect && !declared && !gridOf({hint:report}))notes.push("请说明"+g+"如何变读扣面");
  }
  if(types.includes("节气")&&Array.from(answer).length===2&&!seasons.includes(answer))
    notes.push("未在二十四节气中找到该名称，请核对谜目");
  if(types.includes("化学元素")&&!/符号/.test(p.cat)&&Array.from(answer).length===1&&!elements.includes(answer))
    notes.push("未在简体元素名中找到该字，请核对用字");
  if(!g && !/谐音|同音|离合|拆字|增损|会意/.test(p.hint)){
    const f=norm(p.face),type=types[0];
    // Only request another look for an exact alias, never for a substring or an absent person.
    const rows=type==="三国人物"?kingdom:type==="水浒人物"?heroes:[];
    const direct=rows.find(([name,...keys])=>keys.includes(f) || type==="水浒人物" && aliasMap.get(name)?.includes(f));
    if(direct && answer!==direct[0] && (!Coach.lengthOf(p.cat)||Coach.lengthOf(p.cat)===Array.from(direct[0]).length))
      notes.push("整面恰为另一人物的称谓，需解释别解或核对姓名");
  }
  const plan=inventory(p,map);
  if(plan?.cut && !assembly(answer,plan.left,map) && calculate(p,map).length)
    notes.push("分组去首尾所得部件与候选不符，请核实其他拆法");
  return notes;
}
function transfer(p,map,rows){
  if(!map||gridOf(p))return [];
  const plan=inventory(p,map,true);
  const sounds=/谐音|同音/.test(p.hint)?soundMatches(norm(p.face),p.cat,rows.map(r=>r.term),map):[];
  const hits=[];
  for(const row of rows){
    const shape=plan&&assembly(row.term,plan.left,map);
    if(!shape&&!sounds.includes(row.term))continue;
    const via=row.id?"Wikidata "+row.id:"不同题面人工标注";
    hits.push({answer:row.term,proof:(shape?plan.why+"。"+shape:"逐字同音同调，复核语境")+
      "（"+row.kind+"，"+via+"，仅供核对）",learnedTerm:true});
  }
  return hits;
}
return {transfer,domain,groups,references,calculate,audit,reading,gridOf,details,layouts};
};
