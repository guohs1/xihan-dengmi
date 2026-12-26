// Hermetic data-integrity checks. Only local files, no solver requests or credentials.
import assert from "node:assert/strict";
import {L,ctx,location,listeners,getEl} from "./eval_harness.mjs";
const {Knowledge:K,loadHanzi,loadExtra,Hanzi,Retriever,Prompt}=L.v4;
const lex=ctx.window.DengmiCore.lexicon(), {map}=await loadHanzi(), extra=await loadExtra();
const p=(face,cat,hint="")=>({face,cat,hint});
const proof=q=>Hanzi.solve(q,map,extra);
const answers=q=>Array.from(proof(q),row=>row.answer);
const refs=q=>K.references(q,map).join(" ");
for(const [label,list] of Object.entries(K.details)){
  assert.equal(new Set(list).size,list.length,label);
  assert(list.every(w=>/^\p{Script=Han}+$/u.test(w)),label);
}
assert.equal(lex.heroes.length,108);
assert.equal(lex.heroes.filter(r=>r[2].startsWith("天")).length,36);
assert.equal(lex.heroes.filter(r=>r[2].startsWith("地")).length,72);
for(const [name,nick,star] of lex.heroes){
  assert(refs(p(nick,"泊人")).includes(name));
  assert(refs(p(star,"水浒人物")).includes(name));
  assert(refs(p(name,"水浒绰号")).includes(nick));
}
for(const [name,...zi] of lex.kingdom)for(const other of zi)
  assert(refs(p(other,"三国人物")).includes(name));
for(const [era,name,...keys] of lex.poets)for(const key of keys)
  assert(refs(p(key,era+"代诗人")).includes(name));
for(const [name,...keys] of lex.aliases)for(const key of keys)
  assert(refs(p(key,"水浒人物")).includes(name));
assert.equal(lex.elements.length,118);
assert.equal(new Set(lex.symbols).size,118);
for(const [i,sym] of lex.symbols.entries()){
  assert(/^[A-Z][a-z]?$/.test(sym));
  assert(refs(p(sym,"化学元素")).includes(lex.elements[i]));
  assert(refs(p(String(i+1),"化学元素名")).includes("符号 "+sym+"。"));
}
assert.match(refs(p("元素符号为Fe","化学元素")),/26，元素 铁/);
assert.match(refs(p("第118号元素","化学元素")),/鿫，符号 Og/);
assert.equal(refs(p("CO","化学元素")),"");
assert.equal(refs(p("Fe","物理名词")),"");
assert.equal(Object.values(lex.relations).flat().length,52);
assert.match(refs(p("CO₂","化学名词")),/二氧化碳/);
assert.match(refs(p("Co","化学元素")),/钴/);
assert.match(refs(p("CO","化学名词")),/一氧化碳/);
assert.equal(refs(p("co","化学名词")),"");
assert.match(refs(p("小苏打","化学名词")),/碳酸氢钠/);
assert.doesNotMatch(refs(p("小苏打","化学名词")),/纯碱/);
assert.match(refs(p("费马大定理","数学家")),/费马.*怀尔斯/);
assert.match(refs(p("瓦特","物理名词")),/功率/);
assert.equal(refs(p("瓦特","人名")),"");
assert.equal(lex.seasons.length,24);
assert.match(refs(p("大寒之后","节气")),/立春/);
assert.match(refs(p("第二十四个节气","节气")),/大寒/);
assert.match(refs(p("孔明","水浒人物")),/毛头星/);
assert.match(refs(p("孔明","三国人物")),/诸葛亮/);
assert.doesNotMatch(refs(p("孔明","三国人物")),/毛头星/);
assert.equal(refs(p("青莲居士","宋代诗人")),"");
assert.equal(refs(p("黑旋风","三国人物")),"");
for(const cat of ["化学家","物理学家","数学奖","地名","水浒地名","一成语","三国歇后语"])
  assert.equal(K.domain({cat}).length,0,cat);
const a=p("一脱红尘浊始化","2字数学家"),b=p("脱村松冻忠尾","二字水浒人物");
assert.deepEqual(answers(a),["王虹"]);
assert.deepEqual(answers(b),["林冲"]);
assert.deepEqual(answers({...b,cat:"二字三国人物"}),[]);
assert.deepEqual(answers({...b,face:"脱村冻忠尾"}),[]);
assert.deepEqual(answers({...b,hint:"谐音法"}),[]);
assert.deepEqual(answers({...a,cat:"三字数学家"}),[]);
assert.deepEqual(answers(p("冫中木木","二字水浒人物","离合法")),["林冲"]);
assert.equal(Hanzi.solve(a,null,extra).length,0);
assert.match(refs(p("攻绿","二字物理名词","谐音法")),/功率/);
assert.equal(refs(p("攻绿","二字物理名词")),"");
assert.equal(refs(p("攻绿","二字化学名词","谐音法")),"");
assert(K.audit(a,{answer:"高斯"},map).length);
assert.equal(K.audit(a,{answer:"王虹"},map).length,0);
assert.equal(K.audit(p("某面","二字数学家"),{answer:"甲乙"},map).length,0);
assert(K.audit(p("孔明","三国人"),{answer:"周瑜"},map).length);
for(const [g,input,expected] of [
  ["卷帘","甲乙丙","丙乙甲"],["秋千","甲乙","乙甲"],["上楼","甲乙丙","丙甲乙"],
  ["下楼","甲乙丙","乙丙甲"],["上下楼","甲乙丙丁","丁乙丙甲"],["双钩","甲乙丙丁","丙丁甲乙"],
  ["调首","甲乙丙","乙甲丙"],["调尾","甲乙丙","甲丙乙"],["蕉心","甲乙丙丁","甲丙乙丁"],
  ["解带","甲乙丙","甲丙"],["脱帽","甲乙丙","乙丙"],["脱靴","甲乙丙","甲乙"]]){
  const q=p("未明","成语，"+g+"格");
  assert.equal(K.reading(K.gridOf(q),input),expected);
  assert(K.audit(q,{answer:input,grid:"无格"},map).length);
  assert.equal(K.audit(q,{answer:input,grid:g+"格读作"+expected},map).length,0);
}
assert.equal(K.gridOf(p("秋千","打一字")) ,undefined);
assert.equal(K.gridOf(p("甲","成语","乙中格")),"蕉心格");
assert(K.audit(p("甲","地名","卷帘格"),{answer:"乙丙"},map).length);
for(const mode of ["pure","solo","glyph","auto"]){
  const clue=p("孔明","三国人物");
  assert.doesNotMatch(JSON.stringify(Prompt.messages(clue,mode)),/诸葛亮|按题检索/);
  const pack=Retriever.assistance(clue,{extra},[],mode);
  assert.equal(JSON.stringify(pack).includes("诸葛亮"),mode==="auto");
}
assert.equal(Hanzi.solve(a,map,extra,[],false).length,0);
assert(!JSON.stringify(Retriever.assistance(a,{extra},proof(a),"auto")).includes("高斯"));
assert.deepEqual(answers(p("柚子没货了，供货快不快","二字医疗用语","离合法")),["黄体"]);
location.hash="#/methods";listeners.hashchange[0]();
assert.match(getEl("app").innerHTML,/查看分类词表/);
location.hash="#/solve";listeners.hashchange[0]();
getEl("face").value=a.face+" （2字数学家 ）";
getEl("cat").value="";getEl("hint").value="";
getEl("solveForm").onsubmit({preventDefault(){}});
assert.equal(getEl("cat").value,"2字数学家");
assert.equal(getEl("face").value,a.face);
console.log("Offline knowledge checks passed · categories",Object.keys(K.details).length,
  "entries",Object.values(K.details).flat().length,"unique",new Set(Object.values(K.details).flat()).size);
