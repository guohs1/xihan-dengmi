"use strict";
window.DengmiCore = window.DengmiCore || {};
window.DengmiCore.transfer = function({norm,Knowledge,approved,shared}){
  const labels={"借代":"image","意象":"image","分组":"group","谜格":"grid","错拆":"negative"};
  const atom=/^[一-鿿]{1,8}$/u;
  function annotation(explain){
    const m=/(?:^|[。\n；])\s*(借代|意象|分组|谜格|错拆)[：: ]+([一-鿿]{1,8})\s*(?:→|->)\s*([一-鿿]{1,8})(?=$|[。；\n])/u.exec(explain||"");
    if(m)return {kind:labels[m[1]],trigger:m[2],target:m[3]};
  }
  function valid(t,face){
    if(!t||!atom.test(t.trigger)||!atom.test(t.target)||!face.includes(t.trigger))return false;
    if(t.kind==="grid")return /^(卷帘|秋千|脱靴|脱帽|调尾|掉首)格$/.test(t.target);
    if(t.kind==="group")return /^去(首|尾|首尾)$/.test(t.target);
    return t.kind==="negative"||t.kind==="image";
  }
  function hints(p,st,exclude){
    if(!st.enabled)return [];
    const face=norm(p.face),cat=norm(p.cat),groups=new Map(),seen=new Set();
    const locked=Knowledge.gridOf(p)||/格/.test((p.hint||"")+(p.cat||""));
    function collect(row,local){
      if(!row || (local?(row.feedbackVersion!==4||row.verdict!=="wrong"||row.conflict||row.revised||row.learningPaused):!approved(row)))return;
      const f=norm(row.face),answer=norm(local?row.corrected:row.answer);
      if(!cat||cat!==norm(row.cat)||!f||!answer||f===face||seen.has(f))return;
      seen.add(f);
      const t=local?annotation(row.correctionExplain):row.transfer||annotation(row.explain);
      if(!valid(t,f)||!face.includes(t.trigger)||locked)return;
      const key=t.kind+"/"+t.trigger;
      if(!groups.has(key))groups.set(key,{...t,answers:new Set(),conflict:false});
      const g=groups.get(key);
      if(g.target!==t.target)g.conflict=true;
      g.answers.add(answer);
    }
    for(const row of shared())if(!exclude||row.batch!==exclude)collect(row,false);
    for(const row of st.log||[])collect(row,true);
    const out=[];
    const grids=new Set([...groups.values()].filter(g=>g.kind==="grid").map(g=>g.target));
    for(const g of groups.values()){
      const {kind,trigger:x,target:y,answers,conflict}=g;
      if(conflict||answers.size<(kind==="grid"?3:2))continue;
      if(kind==="grid"){
        if(grids.size!==1||!/倒|逆|翻|反|回|转|换|颠|脱|去|掉/.test(x))continue;
        out.push("遇「"+x+"」可试"+y+"，须按字数与变读核验");
      }else if(kind==="group"){
        const m=new RegExp(x+"([一-鿿]{2,5}?)(?:之|的)?(?:头尾|首尾|头|首|尾|末)?(?:合成|重组|化)?$").exec(face);
        if(m && !(/尾|末/.test(face)&&y==="去首") && !(/头|首/.test(face)&&y==="去尾"))
          out.push("试对「"+m[1]+"」逐字"+y+"，组外字保留");
      }else if(kind==="negative")out.push("「"+x+"」曾误拆成「"+y+"」，重查部件来源");
      else out.push("「"+x+"」可借指「"+y+"」，用余面反证");
    }
    return out.slice(0,2);
  }
  return {annotation,hints,valid};
};
