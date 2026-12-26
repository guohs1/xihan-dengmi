// POST /api/knowledge. Fixed service and fields. No BYOK forwarding or free-text results.
const topics={
  "数学家":"Q170790","物理学家":"Q169470","化学家":"Q593644",
  "诗人":"Q49757","作家":"Q36180","画家":"Q1028181",
  "电影":"Q11424","城市":"Q515"
};
const traffic=new Map();
const qid=x=>typeof x==="string"&&/^Q[1-9]\d{0,11}$/.test(x);
const zh=["zh-hans","zh-cn","zh","zh-hant","zh-tw"];
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{
  "Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"
}});
async function queryWiki(params,signal){
  const url=new URL("https://www.wikidata.org/w/api.php");
  url.search=new URLSearchParams({...params,format:"json",maxlag:"5"}).toString();
  const r=await fetch(url,{signal,redirect:"error",headers:{
    Accept:"application/json","User-Agent":"XihanDengmi/4.2 (https://github.com/guohs1/xihan-dengmi)"
  }});
  if(!r.ok||!r.body)throw Error("source unavailable");
  const reader=r.body.getReader(),decoder=new TextDecoder();
  let size=0,text="";
  try{
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>3000000)throw Error("result too large");
      text+=decoder.decode(value,{stream:true});
    }
  }finally{reader.cancel().catch(()=>{});}
  const json=JSON.parse(text+decoder.decode());
  if(json.error)throw Error("bad response");
  return json;
}
function statements(item,prop,id){
  return (item.claims?.[prop]||[]).filter(s=>
    (s.rank==="preferred"||s.rank==="normal")&&s.mainsnak?.snaktype==="value"&&
    s.mainsnak.datavalue?.value?.id===id&&!s.qualifiers?.P582);
}
// Count explicit provenance only, never imported-from or retrieval dates alone.
// A reference pointer is not a second independently verified publication.
function cited(statement){
  for(const ref of statement.references||[]){
    if(ref.snaks?.P248?.some(x=>qid(x.datavalue?.value?.id)))return true;
    for(const s of ref.snaks?.P854||[]){
      try{
        const u=new URL(s.datavalue.value);
        if(u.protocol==="https:"&&!/(^|\.)(wikipedia|wikidata|wikimedia)\.org$/i.test(u.hostname))return true;
      }catch{}
    }
  }
  return false;
}
function selectWiki(entities,term,kind,ids,truncated){
  const profession=!["电影","城市"].includes(kind), matched=[];
  for(const id of ids){
    const item=entities[id];
    if(!item || item.id!==id || !zh.some(lang=>item.labels?.[lang]?.value===term))continue;
    if(profession&&!statements(item,"P31","Q5").length)continue;
    const claims=statements(item,profession?"P106":"P31",topics[kind]);
    if(claims.length)matched.push({id,referenced:claims.some(cited)});
  }
  if(truncated||matched.length>1)return {state:"ambiguous"};
  if(!matched.length)return {state:"missing"};
  return {state:matched[0].referenced?"cited":"uncited",id:matched[0].id};
}
export async function onRequestPost({request}){
  const url=new URL(request.url), origin=request.headers.get("Origin");
  if(origin && origin!==url.origin)return reply({state:"rejected"},403);
  if(!/^application\/json\b/i.test(request.headers.get("Content-Type")||"")||
     Number(request.headers.get("Content-Length"))>240)return reply({state:"rejected"},400);
  let x;
  try{
    const raw=await request.text();
    if(raw.length>120)throw Error();
    x=JSON.parse(raw);
    if(!x||Object.keys(x).length!==2||typeof x.kind!=="string"||
      !Object.hasOwn(topics,x.kind)||typeof x.term!=="string"||
      !/^\p{Script=Han}{2,6}$/u.test(x.term))throw Error();
  }catch{return reply({state:"rejected"},400);}
  const ip=request.headers.get("CF-Connecting-IP")||"unknown",now=Date.now();
  for(const [key,row] of traffic)if(row.until<=now)traffic.delete(key);
  const row=traffic.get(ip)||{count:0,until:now+60000};
  if(++row.count>8 || traffic.size>=2500)return reply({state:"busy"},429);
  traffic.set(ip,row);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5200);
  const stop=()=>controller.abort();
  request.signal?.addEventListener("abort",stop,{once:true});
  try{
    const search=await queryWiki({action:"wbsearchentities",search:x.term,language:"zh",
      type:"item",limit:"4"},controller.signal);
    if(!Array.isArray(search.search))throw Error();
    const ids=[...new Set(search.search.map(t=>t.id).filter(qid))];
    if(!ids.length)return reply({state:"missing"});
    if(ids.length>3||search["search-continue"]!=null)return reply({state:"ambiguous"});
    const data=await queryWiki({action:"wbgetentities",ids:ids.join("|"),
      props:"labels|claims",languages:zh.join("|")},controller.signal);
    if(!data.entities || ids.some(id=>!data.entities[id]||data.entities[id].missing!==undefined))throw Error();
    return reply(selectWiki(data.entities,x.term,x.kind,ids,false));
  }catch{return reply({state:"unavailable"},503);}
  finally{clearTimeout(timer);request.signal?.removeEventListener("abort",stop);}
}
