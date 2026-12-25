"use strict";
/* 溪寒灯谜 · adaptive */
window.DengmiCore = window.DengmiCore || {};
window.DengmiCore.adaptive = function ({Hanzi,norm,strokeNeedOf}) {

// Derive rules from labels every time. Removal, disabling and corrections take effect
// without incremental counters. Keep the most recent explicit label per structure.
function derive(st,map,exclude) {
  if (!st.enabled || !map) return [];
  const grouped=new Map(), seen=new Set();
  const q=exclude && Hanzi.parse(exclude);
  for (const row of st.log.slice(0,300)) {
    if (!row || row.feedbackVersion!==4 || row.revised || row.conflict ||
        !["right","wrong"].includes(row.verdict)) continue;
    const t=Hanzi.parse(row);
    if (!t || !["⿰","⿱","⿴"].includes(t.op)) continue;
    const {op,a,b}=t, key=JSON.stringify([op,a,b]);
    if (seen.has(key) || (q && q.op===op && q.a===a && q.b===b)) continue;
    seen.add(key);
    const answer=norm(row.verdict==="wrong"?row.corrected:row.answer);
    const [layout,x,y]=Hanzi.structure(answer,map);
    const need=strokeNeedOf(row.cat);
    if (Array.from(answer).length!==1 || !layout || norm(row.face).includes(answer) ||
        (need && map[answer][4]!==need)) continue;
    for (const side of [0,1]) {
      const from=side===0?a:b, to=side===0?x:y;
      const id=[op,side,from].join("/");
      if (!grouped.has(id)) grouped.set(id,{id,op,side,from,examples:[]});
      const valid=layout===op && (side===0?b===y:a===x) && from!==to;
      grouped.get(id).examples.push({answer,to:valid?to:null,other:side===0?b:a});
    }
  }
  const rules=[];
  for (const g of grouped.values()) {
    const values=new Set(g.examples.map(e=>e.to).filter(Boolean));
    if (!values.size) continue;
    const conflict=values.size!==1 || g.examples.some(e=>e.to===null);
    const count=new Set(g.examples.map(e=>e.answer)).size;
    const active=!conflict && count>=2 && new Set(g.examples.map(e=>e.other)).size>=2;
    rules.push({...g,to:[...values].join("/"),count,conflict,active});
  }
  return rules;
}
// A matched pair compares two answers on one puzzle. Count changes in both
// directions, including incorrect alternatives rejected by the UI.
function report(log) {
  const seen=new Set();
  const out={n:0,first:0,final:0,won:0,lost:0};
  for(const row of log.slice().reverse()) {
    if(!row || row.feedbackVersion!==4 || row.source!=="ai" || row.revised || row.conflict ||
       row.known || !["right","wrong"].includes(row.verdict) || !row.trace) continue;
    const k=norm(row.face);
    const answer=norm(row.verdict==="right"?row.answer:row.corrected);
    if(!k || !answer || seen.has(k)) continue;
    seen.add(k);
    const first=norm(row.trace.first)===answer, final=norm(row.answer)===answer;
    out.n++; out.first+=Number(first); out.final+=Number(final);
    if(!first && final) out.won++;
    if(first && !final) out.lost++;
  }
  return out;
}

return {derive,report};
};
