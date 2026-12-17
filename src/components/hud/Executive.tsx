"use client";
import {useState,useEffect,useCallback,useRef} from "react";
import type {ViewCtx,Tab} from "./BrightOS";
import {ReviewStrip} from "./Workflow";
import {suggest,summarize,subscription,type Snapshot,type Finding,type Work} from "./executiveData";
import {heartbeat} from "@/lib/performance/insights";
import {active as openPlan} from "@/lib/planning";
import {todayPT} from "@/lib/business-metrics";
import type {Recommendation} from "./executiveData";
import {health} from "./health";
import "./executive.css";

const money=(n:number)=>n.toLocaleString("en-US",{style:"currency",currency:"USD"});
const date=(s:string)=>new Date(s).toLocaleString("en-US",{timeZone:"America/Los_Angeles",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
function Report({item}:{item:Finding}){
 return <details><summary>{item.title}<small>{item.owner} · {date(item.at)} PT</small></summary><div className="ex-body">{item.body}</div></details>
}
export default function Executive(ctx:ViewCtx){
 const {goTab,hud}=ctx;
 const [d,set]=useState<Snapshot>(),[error,fail]=useState(false),[busy,loading]=useState(false);
 const active=useRef<AbortController|null>(null);
 const refresh=useCallback(async()=>{
  active.current?.abort();
  const c=new AbortController();active.current=c;loading(true);
  const timeout=setTimeout(()=>c.abort(),20000);
  try{
   const res=await fetch("/api/executive",{cache:"no-store",signal:c.signal});
   if(!res.ok)throw Error();
   const data=await res.json();
   if(active.current===c){set(data);fail(false)}
  }catch{if(active.current===c)fail(true)}
  finally{clearTimeout(timeout);if(active.current===c)loading(false)}
 },[]);
 useEffect(()=>{void refresh();const timer=setInterval(()=>{if(!document.hidden)void refresh()},60000);
 return ()=>{clearInterval(timer);active.current?.abort();active.current=null}},[refresh]);
 if(!d)return <main className="ex"><section>{error?"Dashboard unavailable. Check your sign-in and Supabase connection.":"Loading your briefing…"} <button disabled={busy} onClick={refresh}>Retry</button> <button onClick={()=>goTab("command")}>Command</button></section></main>;
 const decisions=hud.loaded&&!hud.coreError?hud.decisions:d.decisions;
 const extra:Recommendation[]=[];
 const op=hud.operations,pulse=op?.watchdog;
 const check=heartbeat(pulse?.checked_at,Date.now());
 const due=ctx.store.data?.plans?.filter(p=>p.payload.kind==="opportunity"&&openPlan(p.payload)&&p.payload.due<=todayPT()).length;
 if(op?.outreach?.optouts)extra.push({title:"Review opt-outs",reason:op.outreach.optouts+" awaiting manual review",target:"pipeline",rank:0});
 if(op?.inbox)extra.push({title:"Restore inbox coverage",reason:op.inbox,target:"sales",rank:1});
 if(op?.outreach?.interest)extra.push({title:"Qualify replies",reason:op.outreach.interest+" possible interest · check originals",target:"pipeline",rank:2});
 if(due)extra.push({title:"Review follow-ups",reason:due+" open opportunities due",target:"pipeline",rank:2});
 if(check!=="Reporting"||pulse?.rejected||pulse?.ghl==="error"||pulse?.google==="error"||pulse?.brief_ok===false||pulse?.overdue_relays||pulse?.schedule_issues)extra.push({title:"Check automation evidence",reason:check!=="Reporting"?check:pulse?.brief_ok===false?"Morning brief missing or unreadable":"Check handoffs, scheduled results and imports",target:"performance",rank:3});
 const s=summarize({...d,decisions},extra);
 const link=(title:string,target:Tab)=><button onClick={()=>goTab(target)}>{title}</button>;
 const tasks=(rows:Work[],empty:string)=>rows.length?rows.map(t=><div className="ex-line" key={t.id}><strong>{t.title}</strong><small>{t.status.replaceAll("_"," ")} · {d.brands.find(b=>b.id===t.brand_id)?.name||s.owner(t)}{t.due_at?" · Due "+date(t.due_at)+" PT":""}</small></div>):<p>{empty}</p>;
 const upcoming=d.jobs.filter(j=>!j.paused&&j.next_at).slice(0,3);
 const sales=hud.operations?.sales;
 const recorded=d.brands.filter(b=>Number(b.revenue_wtd)||Number(b.spend_wtd));
 return <main className="ex"><div className="ex-wrap">
 <header><div><small>BRIGHT OS / EXECUTIVE</small><h1>Daily briefing</h1></div><button onClick={refresh} disabled={busy}>{busy?"Refreshing…":(error?"STALE · Retry · ":"Updated ")+date(d.now)+" PT ↻"}</button></header>
 {d.limited&&<p>Task totals cover only the 500 most recently updated records.</p>}
 <ReviewStrip {...ctx}/>
 <div className="ex-grid">
 <section className="ex-wide ex-hero"><small>01 / ACTION QUEUE</small><h2>Today's priorities</h2>
 {s.priorities.map((p,i)=><button className="ex-priority" key={i} onClick={()=>goTab(p.target==="command"?"mobile":p.target)}><b>0{i+1}</b><span>{p.title}<small>{p.reason}</small></span></button>)}
 {!s.priorities.length&&<p>No outstanding items in the current snapshot.</p>}
 <p>Up to five actions ranked by risk, approval, follow-up and deadline.</p></section>
 <section><small>02 / DECISIONS</small><h2>{decisions.length} awaiting review</h2>
 {decisions.map((a,i)=><div key={i} className="ex-line">{a.title}<small>Requested {date(a.created_at)} PT</small></div>)}
 {!decisions.length&&<p>No decisions awaiting approval.</p>}
 {link("Review decisions","mobile")}</section>
 <section className="ex-wide"><small>03 / INTELLIGENCE</small><h2>Latest findings</h2>
 {["Codex","Cowork"].map(o=><div key={o}><h3>{o}</h3>{d.findings.some(f=>f.owner===o)?d.findings.filter(f=>f.owner===o).map(f=><Report key={f.title} item={f}/>):<p>No report received.</p>}</div>)}
 </section>
 <section><small>04 / RELIABILITY</small><h2>{s.incidents.length} automation {s.incidents.length===1?"alert":"alerts"}</h2>
 {s.incidents.map(j=><div className="ex-line" key={j.slug}>{j.title}<small>{health(j,Date.parse(d.now))} · {j.owner}</small></div>)}
 <p>{hud.operations?`${hud.operations.unverified} schedules awaiting confirmation · ${hud.operations.pending} sync delays`:"Operations check unavailable"}</p>
 <h3>Watchdog · {check}</h3><p>{pulse?date(pulse.checked_at)+" PT · "+(pulse.overdue_relays??"—")+" overdue handoffs":"Start the performance worker to verify coverage."}</p>
 {link("Open Performance","performance")}
 <h3>Sales coverage</h3>
 {sales?<p>{sales.gaps ? sales.gaps+" sales sources need review" : "Sales feeds checked"} · {sales.relay} · {sales.held??"—"} on review hold</p>:<p>Sales coverage unavailable.</p>}
 {link("Open Sales","sales")}
 <h3>Next runs · Pacific</h3>{upcoming.map(j=><div key={j.slug} className="ex-line">{j.title}<small>{date(j.next_at!)} · {j.owner}</small></div>)}{link("Automations","control")}</section>
 <section style={{gridColumn:"1 / -1"}}><small>WORKLOAD / ACTIVE ASSIGNMENTS</small>{["Codex","Cowork","Alyssa","Dr. Bright"].map(n=><span key={n} style={{marginRight:22}}>{n} · {s.open.filter(t=>suggest(t,s.owner(t))===n).length} assigned or proposed</span>)}{s.open.filter(t=>s.owner(t)==="Unassigned").map(t=><p key={t.id}>{t.title} → Suggested: {suggest(t,"Unassigned")}</p>)}{link("Review handoffs","analytics")}</section>
 <section><small>05 / DELIVERY</small><h2>Engineering</h2>
 <p>{s.engineering.length} open · {s.done} verified or shipped tasks updated in 7 days</p>{tasks(s.engineering,"No open Codex assignments.")}{link("Task board","board")}</section>
 <section><small>06 / OPERATIONS</small><h2>Alyssa’s assignments</h2>{tasks(s.va,"No open VA assignments.")}{link("Handoffs","analytics")}</section>
 <section><small>07 / GROWTH</small><h2>Research and flagged work</h2>
 {s.leads.map(f=><Report key={f.title} item={f}/>)}{tasks(s.opportunities,s.leads.length?"":"No flagged opportunities or lead reports yet.")}{link("Review pipeline","pipeline")}</section>
 <section className="ex-wide"><small>08 / BUSINESS PERFORMANCE</small><h2>Shared month · {d.business?.month??"—"}</h2>
 {d.business?<p>Net collections · {d.business.net===null?"—":money(d.business.net/100)} · {d.business.reported} of 7 manual sources · {d.business.feeds} of 6 aggregate feeds{d.business.at?" · saved "+date(d.business.at)+" PT":""}</p>:<p>Shared monthly totals unavailable.</p>}
 <h3>Week to date</h3><p>Legacy brand counters · Unconfirmed zeros hidden.</p>
 {!recorded.length&&<p>No nonzero revenue or spend recorded. Check brand reporting before interpreting totals.</p>}
 <details open={!!recorded.length}><summary>{d.brands.length} business records · {recorded.length} with activity</summary>
 <table><thead><tr><th>Business</th><th>Revenue</th><th>Spend</th><th>Open</th></tr></thead><tbody>{d.brands.map(b=><tr key={b.id}><td>{b.name}</td><td>{!Number(b.revenue_wtd)?"—":money(Number(b.revenue_wtd))}</td><td>{!Number(b.spend_wtd)?"—":money(Number(b.spend_wtd))}</td><td>{s.open.filter(t=>t.brand_id===b.id).length}</td></tr>)}</tbody></table></details>{link("Brands","brands")} {link("Business dashboard","business")}</section>
 <section><small>09 / AI OPERATING COSTS</small><h2>{money(subscription)} / week</h2>
 <p>Subscription estimate · $300 × 12 ÷ 52</p><div className="ex-line">ChatGPT · $100/mo<br/>Claude · $200/mo</div>
 <h3>Metered usage · last 7 days</h3><p>{d.metered===null?(d.count?"Incomplete cost records":"No sessions logged"):money(d.metered)+" across "+d.count+" sessions"}</p>{link("Usage and costs","analytics")}</section>
 </div></div></main>
}