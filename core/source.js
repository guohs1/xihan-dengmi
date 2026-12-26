"use strict";
window.DengmiCore=window.DengmiCore||{};
// Transport only. Keep all evidence decisions in research.js.
window.DengmiCore.lookupTerm=async function({kind,term},signal){
  const ctl=new AbortController(),stop=()=>ctl.abort();
  const timer=setTimeout(stop,6500);
  signal?.addEventListener("abort",stop,{once:true});
  try{
    const response=await fetch("/api/knowledge",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({kind,term}),signal:ctl.signal,credentials:"omit",referrerPolicy:"no-referrer",redirect:"error"});
    if(response.ok)return await response.json();
  }finally{clearTimeout(timer);signal?.removeEventListener("abort",stop);}
};
