"use strict";
/* 溪寒灯谜 · panels */
window.DengmiCore = window.DengmiCore || {};
window.DengmiCore.panels = function ({esc,Adaptive,Hanzi}) {

function localPanel(p,local,available) {
  const rows=local.slice(0,6).map(x=>'<li><b>'+esc(x.answer)+'</b>　'+esc(x.proof)+
    (x.ruleId?' <span class="meta">已用迁移规律 '+esc(x.ruleId)+'</span>':'')+'</li>').join("");
  const status=!available?"汉字分片未就绪，已跳过依赖字形库的计算。":
    "未找到可核对的本机组合，可尝试模型独立解题。";
  return '<h2>本机试解</h2>'+(rows?'<p class="meta">找到 '+local.length+
    ' 个候选，最多展示 6 个。请核对字形、共笔与谜目。</p><ol>'+rows+'</ol>':'<p class="meta">'+status+'</p>')+
    (available && Hanzi.parse(p)?'<details><summary>用已核实的正解教它</summary>'+
    '<p class="meta">只存本机，按当前题目记录一次人工标注，不消耗模型额度。相同结构以最新标注为准。</p>'+
    '<div class="btnrow"><input id="teachAnswer" type="text" maxlength="2" placeholder="已核实的单字" aria-label="已核实的单字">'+
    '<button class="btn plain" id="teachLocal" type="button">确认并重算</button></div><p id="teachStatus" role="status"></p></details>':'');
}
function controls() {
  return '<div class="solve-field"><label for="solveMode">作答策略</label>'+
    '<select id="solveMode"><option value="auto">自动 · 先独立，按需复核</option>'+
    '<option value="pure">纯模型 · 仅题面与格式</option>'+
    '<option value="solo">独立 · 精简解谜提示</option>'+
    '<option value="glyph">字形 · 复核只用本机计算</option></select></div>'+
    '<p class="meta">首轮不发题库、历史或本机候选。自动模式复核可发送相关例题和已审核规律。纯模型与独立模式不调取辅助材料。</p>'+
    '<label><input id="deepSolve" type="checkbox"> 深度复核（仅自动和字形模式）</label>'+
    '<p class="meta">通常 1 次。含异常重试在内，默认最多 2 次，深度最多 3 次。</p>'+
    '<div class="btnrow"><button class="btn" id="aiSolveBtn">开始作答</button></div><div id="aiSolveOut"></div>';
}
function tracePanel(trace,warning) {
  const attempts=trace.attempts.map((a,i)=>{
    const label=(i+1)+" · "+a.stage+(trace.chosen===i+1?"（采用）":"");
    const lines=[...new Set([a.reason,...(a.issues||[]),...(a.facts||[])].filter(Boolean))];
    return '<p><b>'+esc(label)+'</b>　'+esc(a.error||a.answer||"未解")+' · '+a.chars+' 字符</p>'+
      lines.map(t=>'<p class="meta">'+esc(t)+'</p>').join("");
  }).join("");
  const meter=trace.tokens!=null?' · '+trace.tokens+' Token':' · 用量未完整返回';
  return (warning?'<div class="notice">'+esc(warning)+'</div>':'')+
    '<details><summary>请求 '+trace.requests+' / '+trace.limit+' 次'+meter+' · 查看各轮取舍和辅助材料</summary>'+
    attempts+(trace.materials.length?trace.materials.map(b=>'<p><b>'+esc(b.label)+'</b>　'+esc(b.text)+'</p>').join(""):
      '<p>未注入辅助材料。</p>')+'</details>';
}
function progress(st,map) {
  const s=Adaptive.report(st.log);
  const rules=Adaptive.derive(st,map);
  return '<h2>独立作答与迁移</h2><p class="meta">近 300 条记录中，排除已知题、追问改答、冲突与未判定项。每个谜面只计首次有效判定。仅比较谜底。</p>'+
    '<p>'+(s.n?'已标注 '+s.n+' 题，独立首轮命中 '+s.first+'，最终命中 '+s.final+'。改对 '+s.won+'，改错 '+s.lost+'。':'暂无可比较的新题。')+'</p>'+
    '<p class="meta">位置明确的字谜可从人工正解学习偏旁变形。两个异底、异搭配吻合后才试用，遇反例暂停。关掉学习后停用。</p>'+
    Adaptive.safeguards(st).map(g=>'<p>纠错提醒（'+g.count+' 个不同正解）'+esc(g.text)+'</p>').join("")+
    (!st.enabled?'<p>学习已关闭。</p>':!map?'<p>字形库未加载。</p>':
    rules.length?'<ul>'+rules.map(r=>'<li>'+esc(r.op+' '+(r.side?'第二':'第一')+'部件　'+r.from+' → '+r.to)+
      '　'+r.count+' 个异底 · '+(r.conflict?'冲突停用':r.active?'可迁移':'待验证')+'</li>').join("")+'</ul>':
      '<p class="meta">暂无变形规律。</p>');
}

return {localPanel,controls,tracePanel,progress};
};
