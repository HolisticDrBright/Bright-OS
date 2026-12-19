"use client";
import {useEffect,useState} from "react";

export default function PracticeTotals(){
 const [counts,setCounts]=useState<Record<string,number|null>>({});
 const [status,setStatus]=useState("Checking reporting connection…");
 const [reload,retry]=useState(0);
 useEffect(()=>{
  const abort=new AbortController();
  setCounts({});setStatus("Checking reporting connection…");
  fetch("/api/quantum-mind",{cache:"no-store",signal:abort.signal}).then(async r=>{
    if(abort.signal.aborted)return;
    if(!r.ok){setStatus(r.status===503?"Awaiting reporting connection":"Report unavailable");return}
    const rows=await r.json();
    if(!abort.signal.aborted){setCounts(rows);setStatus("Under 10 includes zero. Feedback is voluntary.")}
  }).catch(()=>{if(!abort.signal.aborted)setStatus("Report unavailable")});
  return ()=>abort.abort();
 },[reload]);
 return <section style={{padding:18,border:"1px solid #557778",borderRadius:14,marginBlock:18}}>
 <strong>Quantum Mind · Rolling 30 days</strong>
 <button style={{marginLeft:16}} onClick={()=>retry(n=>n+1)}>Refresh</button>
 <div style={{display:"flex",flexWrap:"wrap",gap:22,marginBlock:12}}>{Object.entries(counts).map(([key,n])=><div key={key}>{key}<br/><strong>{n??"Under 10"}</strong></div>)}</div>
 <small role="status">{status}</small></section>
}
