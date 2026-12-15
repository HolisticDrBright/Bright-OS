"use client";
import {useState,useEffect,useCallback} from "react";
import type {ViewCtx} from "./BrightOS";
import {isReport,relayState} from "@/lib/relay";
import {health,type Job} from "./health";
import {C,F} from "./theme";
type Note={title:string;status:string;obsidian_path:string|null;created_at:string;frontmatter:{relay_to:string;relay_from:string;relay_text?:string}};
type Snapshot={manual:{report:string;outcome:string;ran_at:string}[];jobs:Job[];notes:Note[];decisions:{title:string}[];asOf:string};
const stamp=(s:string|null)=>s?new Date(s).toLocaleString("en-US",{timeZone:"America/Los_Angeles",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}):"—";
const panel={padding:16,border:"1px solid #21405a",background:"#091626ed",borderRadius:10,minWidth:0};
const input={background:"#10273b",color:C.arc,border:"1px solid #28516c",padding:8,borderRadius:6};
export default function Control({hud,goTab}:ViewCtx){
 const [data,set]=useState<Snapshot>(),[error,warn]=useState(false),[filter,choose]=useState("All"),[query,search]=useState(""),[msg,say]=useState("");
 const [usage,read]=useState("No estimates saved");
 const refresh=useCallback(async()=>{
  try{const r=await fetch("/api/control",{cache:"no-store"});if(!r.ok)throw Error();set(await r.json());warn(false)}catch{warn(true)}
 },[]);
 useEffect(()=>{void refresh();const t=setInterval(refresh,60000);
 try{const v=JSON.parse(localStorage.getItem("bright.usage.v1")||"null");if(v)read("ChatGPT "+v[0]+"% · Claude "+v[1]+"% · "+v[2])}catch{}
 return ()=>clearInterval(t)},[refresh]);
 if(!data)return <button style={{...input,position:"relative",zIndex:5,margin:24}} onClick={refresh}>{error?"Unavailable · Retry":"Loading schedules…"}</button>;
 const {jobs,notes,decisions,asOf}=data, now=Date.parse(asOf);
 const state=(j:Job)=>health(j,now);
 const alert=(j:Job)=>["Partial","Failed","Receipt overdue"].includes(state(j));
 const handoffs=notes.filter(n=>!["shipped","verified"].includes(n.status)&&!isReport(n));
 const visible=jobs.filter(j=>(filter==="All"||filter===j.owner||(filter==="Attention"&&alert(j))||(filter==="Unconfirmed"&&["Provider only","Read-only · check Cowork","Awaiting receipt"].includes(state(j)))||(filter==="Paused"&&j.paused))&&j.title.toLowerCase().includes(query.toLowerCase()));
 async function record(form:HTMLFormElement,slug:string){
  const values=new FormData(form);
  try{const r=await fetch("/api/control",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({slug,outcome:values.get("outcome"),report:values.get("report"),ran_at:new Date(String(values.get("time"))).toISOString()})});
  if(!r.ok)throw Error();form.reset();say("Receipt recorded");await refresh()}catch{say("Receipt not saved. Check the time and duplicates.")}
 }
 return <main style={{position:"relative",zIndex:5,height:"calc(100dvh - 92px)",overflow:"auto",padding:20,lineHeight:1.55}}>
 <div style={{maxWidth:1600,margin:"auto"}}>
 <div style={{color:C.cyan,fontFamily:F.mono}}>OPERATIONS / PACIFIC TIME · {error?"STALE DATA":stamp(asOf)} <button style={input} onClick={refresh}>Refresh</button></div>
 <h1 style={{fontFamily:F.orbitron,fontSize:"clamp(18px,5vw,23px)",color:C.bright,margin:"12px 0"}}>Automation Control Center</h1>
 <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,155px),1fr))",gap:10}}>
 {[[jobs.filter(j=>!j.paused).length,"Active schedules"],[jobs.filter(alert).length,"Need attention"],[handoffs.length,"Open handoffs"],[decisions.length,"Pending approvals"],["$300 / mo","Subscriptions"],[hud.metrics?.measured_month?"$"+hud.metrics.total_30d_usd.toFixed(2):"—","Metered · 30 days"]].map(([n,label],i)=><div key={label} style={panel}><div style={{color:i===1&&n?C.gold:C.arc,fontSize:23,fontWeight:700}}>{n}</div>{label}</div>)}
 </div>
 <p style={{margin:"12px 0"}}>Manual weekly usage · {usage} <button style={input} onClick={()=>goTab("analytics")}>Edit estimates</button> ChatGPT $100 + Claude $200. Per-run costs unavailable.</p>
 {data.manual.map(m=><details key={m.ran_at} style={panel}><summary style={{cursor:"pointer",color:C.gold}}>Cowork · Manual setup · {stamp(m.ran_at)} · {m.outcome}</summary><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{m.report}</p></details>)}
 <p role="status" style={{color:C.gold,marginBottom:12}}>{hud.operations?[hud.operations.inbox,hud.operations.inventoryStale?"Schedule inventory older than 7 days":null,hud.operations.pending?hud.operations.pending+" relay notes unsynced for over 10 min":null].filter(Boolean).join(" · "):"System checks unavailable"}</p>
 <section style={panel}>
 <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>{["All","Attention","Unconfirmed","Codex","Cowork","Paused"].map(x=><button key={x} aria-pressed={filter===x} style={{...input,color:filter===x?"#061729":C.arc,background:filter===x?C.cyan:input.background}} onClick={()=>choose(x)}>{x}</button>)}<input style={input} aria-label="Search schedules" placeholder="Find automation" value={query} onChange={e=>search(e.target.value)}/></div>
 <p style={{margin:"12px 0",color:C.secondary}}>Schedule snapshot · Codex from ChatGPT, Cowork from handoff. Provider only means the schedule exists without automatic receipts. Other tracked runs are overdue after 60 minutes. Expand a row for reports and approval rules.</p>
 <div role="status">{msg}</div>
 <div style={{overflowX:"auto"}}><div style={{minWidth:850}}>
 {<div style={{display:"grid",gridTemplateColumns:"2fr 1fr 1fr 1fr 1fr",padding:10,fontFamily:F.mono,color:C.cyan}}>{["AUTOMATION","OWNER","LAST SUCCESS","NEXT RUN","STATUS"].map(x=><span key={x}>{x}</span>)}</div>}
 {!visible.length&&<p>No matching schedules.</p>}
 {visible.map(j=>{
 const note=notes.find(n=>n.obsidian_path?.startsWith("Tasks/Relay-report-"+j.slug+"-"));
 const useNote=note&&(!j.report_at||Date.parse(note.created_at)>Date.parse(j.report_at));
 return <details key={j.slug} style={{borderTop:"1px solid #20384c"}}>
 <summary style={{display:"grid",gridTemplateColumns:"2fr 1fr 1fr 1fr 1fr",alignItems:"center",cursor:"pointer",padding:"13px 10px"}}>
 <strong style={{color:C.bright}}>› {j.title}</strong><span>{j.owner}</span><span>{stamp(j.success_at)}</span><span>{stamp(j.next_at)}</span><span style={{color:alert(j)?C.gold:state(j)==="Successful"?C.green:C.arc}}>{state(j)}</span></summary>
 <div style={{...panel,background:"#0e2134"}}><p>{j.cadence} · {j.at_time.slice(0,5)} {j.zone} · Tracked from {j.starts} · Snapshot {stamp(j.checked_at)}</p>
 <strong>Approval / scope · {j.policy}</strong>
 {(j.outputs??[j]).map(o=><p key={o.slug}>Receipt · {o.slug} · {stamp(o.ran_at)} {o.outcome??"unconfirmed"}</p>)}
 {j.outputs?.map(o=><details key={o.slug}><summary>{o.slug} · last report {stamp(o.report_at)}</summary><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{o.latest_report||"No report received."}</p></details>)}
 <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",margin:"10px 0"}}>{useNote?stamp(note.created_at)+" · "+String(note.frontmatter.relay_text):j.outputs?null:j.latest_report?stamp(j.report_at)+" · "+j.latest_report:"No report received."}</p>
 <form style={{display:"flex",flexWrap:"wrap",gap:8}} onSubmit={e=>{e.preventDefault();void record(e.currentTarget,String(new FormData(e.currentTarget).get("slug")))}}>
 <select aria-label="Receipt stream" name="slug" style={input}>{(j.outputs??[j]).map(o=><option key={o.slug}>{o.slug}</option>)}</select>
 <label>Actual finish (device time) <input required name="time" type="datetime-local" style={input}/></label>
 <select aria-label="Outcome" name="outcome" style={input}><option value="completed">Completed</option><option value="partial">Partial</option><option value="failed">Failed</option><option value="no_update">No changes</option></select>
 <textarea required maxLength={3000} name="report" placeholder="Report or failure details" aria-label="Report" style={{...input,flex:1}}/><button style={input}>Log result</button></form></div></details>})}
 </div></div></section>
 <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,280px),1fr))",gap:12,marginTop:12}}>
 <section style={panel}><button style={input} onClick={()=>goTab("analytics")}>Handoffs ↗</button>{handoffs.map((n,i)=><p key={i}>{String(n.frontmatter.relay_from)} → {String(n.frontmatter.relay_to)} · {n.title} · {relayState(n)}</p>)}{!handoffs.length&&" No open handoffs"}{notes.length===500&&" Showing latest 500 relay records"}</section>
 <section style={panel}><button style={input} onClick={()=>goTab("command")}>Approvals ↗</button>{decisions.map((d,i)=><p key={i}>{d.title}</p>)}{!decisions.length&&" No pending decisions"}</section></div>
 </div></main>
}