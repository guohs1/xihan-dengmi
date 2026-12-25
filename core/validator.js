"use strict";
/* 溪寒灯谜 · validator */
window.DengmiCore = window.DengmiCore || {};
window.DengmiCore.validator = function ({Coach,norm,getMap,getEngine,normalizeSolve,normReassembly,normalizeReflect}) {
function strokeNeedOf(cat) {
  var m = String(cat || "").match(/(\d+)\s*[笔画]/);
  if (m) return +m[1];
  m = String(cat || "").match(/([一二三四五六七八九十]+)\s*[笔画]/);
  if (!m) return 0;
  var num = { "一":1,"二":2,"三":3,"四":4,"五":5,"六":6,"七":7,"八":8,"九":9 };
  var t = m[1];
  if (t === "十") return 10;
  if (t.indexOf("十") === 0) return 10 + (num[t[1]] || 0);
  if (t.indexOf("十") > 0) return (num[t[0]] || 1) * 10 + (num[t[2]] || 0);
  return num[t] || 0;
}
function validateRiddle(r) {
  var errs = [], _hanziMap = getMap();
  if (!r.face || !r.answer) errs.push("谜面或谜底为空");
  var faceSet = new Set(Array.from(norm(r.face)));
  for (const ch of new Set(Array.from(norm(r.answer)))) {
    if (faceSet.has(ch)) errs.push("面底相犯：底含面中字「"+ch+"」");
  }
  var expectedLength=Coach.lengthOf(r.category);
  if(expectedLength && Array.from(norm(r.answer)).length!==expectedLength) errs.push("谜目要求 "+expectedLength+" 字");
  var need = strokeNeedOf(r.category || "");
  if (need && !_hanziMap) errs.push("笔画未核：汉字库未加载");
  if (need && _hanziMap && Array.from(norm(r.answer)).length === 1) {
    var hit = _hanziMap[norm(r.answer)];
    if (hit && hit[4] && hit[4] !== need) errs.push("笔画不符：谜目要求 " + need + " 笔，谜底「" + norm(r.answer) + "」为 " + hit[4] + " 画");
    if (!hit || !hit[4]) errs.push("笔画未核：谜底字不在汉字库，无法核对 " + need + " 笔要求");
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
  var missing = Coach.missing(f,covered);
  if (steps.length && missing.length)
    errs.push("谜面字未逐段映射（抛荒）：" + missing.join("、"));
  if (steps.length && Coach.missing(covered,f).length)
    errs.push("分段多用或误用了谜面材料，须说明是否共用");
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
function solveIssues(r,p) {
  const issues=validateRiddle({face:p.face,answer:r.answer,category:p.cat}).concat(validateAnalysis(p.face,p.cat,r));
  const engine=getEngine(), map=getMap();
  if(r.answer && map && engine.parse(p)) {
    const checks=engine.solve(p,map,{});
    if(checks.length && !checks.some(c=>c.answer===norm(r.answer)))
      issues.push("候选与谜面明确的字形操作冲突，须另证别解");
  }
  return issues;
}
function parseFinal(text, opts) {
  var obj=Coach.parse(text);
  if (!obj) return null;
  if (!opts.requireSteps) {
    if (opts.think && opts.think.kind==="二次反思") {
      var ref=normalizeReflect(obj);
      if (!ref.rule && !ref.strategy && !ref.keyInsight) return null;
    }
    return obj;
  }
  if (typeof obj.answer!=="string") return null;
  var r=normalizeSolve(obj);
  r.answer=r.answer.trim();
  r.methods=[].concat(r.methods || r.methodChain || []).filter(x=>typeof x==="string");
  r.reassembly=normReassembly(r);
  delete r.answerOrigin;
  delete r.state;
  return Coach.assess(r,opts,solveIssues(r,opts));
}

return {validateRiddle,validateAnalysis,solveIssues,parseFinal,strokeNeedOf};
};
