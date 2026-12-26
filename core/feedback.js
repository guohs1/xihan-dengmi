"use strict";
window.DengmiCore = window.DengmiCore || {};
window.DengmiCore.feedback = function({learnLocal,thinkLoad,downloadJson,Transfer}){
  const schema="dengmi-learning-corpus-1", url="https://github.com/guohs1/xihan-dengmi/issues/new";
  const unsafe=/[\x00-\x1f<>\x7f\x60\u202a-\u202e\u2066-\u2069]|:\/\/|@|sk-[a-z0-9_-]{8}|(?:gh[pousr]_|github_pat_)|bearer\s|api[_ -]?key/i;
  const key=s=>s.normalize("NFKC").replace(/[\s\p{P}\p{Z}]/gu,"");
  const label=x=>/[格]/.test(x.cat+(x.hint||""))?"谜格":/成语/.test(x.cat)?"成语":
    /打一字|单字|少笔|^字$/.test(x.cat)?"字谜":/人名|地名|作家|学家|名人|专名/.test(x.cat)?"专名":"其他";
  const types=["错拆","漏扣","字数","谜格","谐音","别解","类别","面底相犯","笔画","知识缺失"];
  function project(x){
    const {face,cat,answer}=x;
    const explain=typeof x.explain==="string"?x.explain.replace(/\r?\n/g,"；"):"";
    if(![face,cat,answer,explain].every((v,i)=>typeof v==="string"&&(i===3||key(v))&&
        v.length<=[120,60,80,900][i]&&!unsafe.test(v)))return;
    const err=JSON.stringify([x.errorTypes,x.tags,x.errorTags]);
    const errorTags=types.filter(t=>err.includes(t)).slice(0,8);
    if(!errorTags.length)errorTags.push(/拆|部件|字形/.test(err)?"错拆":"待归因");
    const methods=(Array.isArray(x.methods)?x.methods:[]).filter(m=>typeof m==="string"&&/^m(0[1-9]|[1-3]\d|40)$/.test(m)).slice(0,8);
    const transfer=Transfer.annotation(explain);
    return {face,cat,answer,explain,methods,source:"用户纠错",state:"pending",status:"pending",enabled:false,
      typeTags:[x.typeTags?.[0]==="谜格"?"谜格":label(x)],errorTags,...(Transfer.valid(transfer,face)?{transfer}:{})};
  }
  const pack=items=>({schema,items});
  function issue(x){
    const row=project(x);
    if(!row||row.explain.trim().length<4)return "";
    const body="请核验谜底、解析和迁移范围。仅在有权公开时提交。\n~~~json\n"+JSON.stringify(pack([row]))+"\n~~~";
    const link=url+"?"+new URLSearchParams({title:"[待审语料] "+row.typeTags[0]+" "+row.face.slice(0,40),labels:"corpus-pending",body});
    return link.length<=6500?link:"";
  }

  // Short transactions survive the 300-entry solve log. Never store model replies or settings.
  const memory=new Map();
  function db(action){
    return new Promise((resolve,reject)=>{
      const open=indexedDB.open("dengmi-review-v1",1);
      open.onupgradeneeded=()=>open.result.createObjectStore("queue");
      open.onerror=open.onblocked=()=>reject(Error("无法存档"));
      open.onsuccess=()=>{
        const db=open.result,tx=db.transaction("queue","readwrite"),req=action(tx.objectStore("queue"));
        tx.oncomplete=()=>resolve(req.result);
        tx.onabort=()=>reject(tx.error);
        db.close();
      };
    });
  }
  let lock;
  async function allowed(row){
    if(!row)return false;
    lock??=fetch("learn/holdout.json",{cache:"no-cache"}).then(r=>{
      if(!r.ok)throw Error();
      return r.json();
    }).catch(()=>{lock=null;throw Error()});
    const manifest=await lock;
    if(Object.keys(manifest).length<150)throw Error();
    const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key(row.face)));
    return !(Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("") in manifest);
  }
  async function archive(x,anchor){
    const row=project(x),node=anchor&&document.getElementById(anchor);
    if(node){node.replaceChildren();node.dataset.current=JSON.stringify(row)}
    const state=learnLocal();
    if(!row||!state.enabled||state.grow===false)return;
    const id=key(row.face);
    memory.set(id,row);
    try{await db(s=>s.put(row,id));memory.delete(id)}
    catch{if(node)node.textContent="待审队列存储受限，请及时导出。"}
    if(node){
      try{
        if(!await allowed(row)||node.dataset.current!==JSON.stringify(row))return;
        const link=issue(row);
        if(link){
          const a=document.createElement("a");
          Object.assign(a,{href:link,target:"_blank",rel:"noopener noreferrer",textContent:"预填 GitHub Issue（内容会发往 GitHub，核对后再公开提交）"});
          node.append(a);
        }else node.append("请到经验库补齐解析或导出待审文件。");
      }catch{node.append("暂无法检查隔离清单，恢复联网后可在经验库复查。")}
    }
    if(document.getElementById("reviewPick"))bind();
  }
  function panel(){
    return '<details class="notice" id="reviewBox"><summary>贡献公共知识库 · 待审队列</summary>'+
      '<p>仅本机存档。清空解题记录不会清空独立队列。只贡献有权分享的内容。打开预填链接会把下方一题发给 GitHub，提交后可能公开。</p>'+
      '<p id="reviewInfo"></p><select id="reviewPick" aria-label="待审题目" style="max-width:100%"></select>'+
      '<p><label>人工核实的解析<textarea rows="3" id="reviewExplain"></textarea></label>'+
      '<label>错误归因 <select id="reviewTag">'+["待归因",...types].map(t=>"<option>"+t+"</option>").join("")+'</select></label></p>'+
      '<p class="meta">可在解析末尾另起一句标注，如「借代：鸿雁→书信」「分组：各去→去首」「谜格：倒读→秋千格」「错拆：明→日口」。</p>'+
      '<pre id="reviewPreview" style="white-space:pre-wrap;overflow-wrap:anywhere"></pre>'+
      '<div class="btnrow"><a id="reviewIssue" target="_blank" rel="noopener noreferrer"></a>'+
      '<button type="button" class="btn plain" id="reviewExport" disabled>导出全部待审 corpus.json</button>'+
      '<button type="button" class="btn plain" id="reviewClear">清空独立队列</button></div></details>';
  }
  async function bind(){
    const $=id=>document.getElementById("review"+id);
    const pick=$("Pick"),info=$("Info"),link=$("Issue");
    if(!pick||!pick.replaceChildren)return;
    const box=$("Box");
    if(!box.open){box.ontoggle=()=>{if(box.open){box.ontoggle=null;bind()}};return}
    const st=learnLocal(),rows=new Map();
    let note="",blocked=0;
    const add=x=>{const row=project(x);if(row)rows.set(key(row.face),row);else blocked++};
    for(const x of [...st.log].reverse())if(x?.verdict==="wrong"&&x.corrected&&!x.conflict)
      add({...x,answer:x.corrected,explain:x.correctionExplain||""});
    for(const x of [...thinkLoad()].reverse())if(x?.correctAnswer&&x.explainSource==="用户解析")
      add({...x,answer:x.correctAnswer,explain:x.correctExplain});
    for(const x of st.items)if(x?.face&&x.answer&&!rows.get(key(String(x.face)))?.explain)add(x);
    try{for(const x of await db(s=>s.getAll()))add(x)}catch{note="存储受限，请先导出。"}
    for(const x of memory.values())add(x);
    $("Clear").onclick=async()=>{
      if(!confirm("仅清空独立队列？个人题库、思考和记录中的条目仍会显示。"))return;
      try{await db(s=>s.clear());memory.clear();bind()}catch{info.textContent="清空失败"}
    };
    let list=[];
    try{
      for(const row of rows.values())if(await allowed(row))list.push(row);else blocked++;
    }catch{info.textContent="无法验证隔离清单，暂不开放贡献。";return}
    if(pick!==$("Pick"))return;
    pick.replaceChildren();
    list.forEach((x,i)=>pick.append(new Option(x.face+" · "+x.cat,i)));
    info.textContent=note+"可导出 "+list.length+" 条，已排除隔离题、格式异常或疑似敏感记录 "+blocked+" 条。编辑只作用于本次导出。";
    const edit=()=>{
      const i=+pick.value,x=list[i];
      const row=x&&project({...x,explain:$("Explain").value.trim().replace(/\r?\n/g,"；"),errorTags:[$("Tag").value]});
      $("Export").disabled=!row;
      if(row)list[i]=row;
      $("Preview").textContent=row?JSON.stringify(pack([row]),null,2):"无可用条目，或内容敏感、过长。";
      link.removeAttribute("href");
      const href=row&&issue(row);
      if(href)link.href=href;
      link.textContent=href?"预填 GitHub Issue":"解析至少四字，长文请导出文件。";
    };
    pick.onchange=()=>{
      const x=list[+pick.value];
      $("Explain").value=x?.explain||"";$("Tag").value=x?.errorTags[0]||"待归因";edit();
    };
    $("Explain").oninput=$("Tag").onchange=edit;
    $("Export").onclick=()=>downloadJson(pack(list),"corpus.pending.json");
    pick.onchange();
  }
  return {project,issue,pack,archive,panel,bind};
};
