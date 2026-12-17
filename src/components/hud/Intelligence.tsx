"use client";
import { useState } from "react";
import { usePrivate } from "./Workflow";
import type { Entry } from "@/lib/marketing/model";
import { funnels,getProfile } from "@/lib/marketing/portfolio";
import { evaluateWindow,experiment,leadPriority,fresh } from "@/lib/growth";
import "./intelligence.css";
type Funds={program:string,business:string,category:string,stage:string,deadline:string|null,terms:string,next_action:string,evidence:string,requested_usd:number|null,awarded_usd:number|null,received_usd:number|null};
type Summary={today:string,rows:Entry[],funds:Funds[],reviews:{week_start:string,scope:string,decision:string,signal:string,proposal:string,metric:string,evidence:string}[],
health?:{checked_at:string,relay_ok:boolean,ghl:string,google:string,source_issues:number,schedule_issues:number},
sales:null|{at:string,rows:{name:string,sent:number,replies:number,automatic:number,bounces:number}[]},
traffic:{business:string,through:string,metrics:{sessions?:number,booking_completed?:number}}[],
payments:{source:string,through:string,gross:number,refunds:number}[]};
const usd=(x:number|null|undefined)=>x==null||!Number.isFinite(x)?"—":x.toLocaleString("en-US",{style:"currency",currency:"USD"});
const cents=(x:number|null)=>usd(x==null?null:x/100);
export default function Intelligence(){
 const {data:d,failed,reload}=usePrivate<Summary>("/api/intelligence");
 const [view,set]=useState("Revenue"),[query,search]=useState(""),[ab,edit]=useState(["","","",""]),[flags,toggle]=useState([false,false,false,false]);
 if(failed||!d)return <section className="intel">{failed?"Incomplete data. Check the reporting connection.":"Reading private reports…"} <button onClick={reload}>Retry</button></section>;
 const h=d.health,s=d.sales,month=d.today.slice(0,7);
 const sum=(field:"sent"|"replies"|"bounces"|"automatic")=>s?.rows.length&&s.rows.every(r=>Number.isInteger(r[field]))?s.rows.reduce((n,r)=>n+r[field],0):null;
 const campaigns=d.rows.filter(r=>r.payload.kind==="campaign"&&!["soluna","wealth"].includes(r.payload.scope));
 const reads=d.rows.flatMap(r=>r.payload.kind==="measurement"&&r.payload.month===month?[r.payload]:[]);
 const matches=reads.filter(m=>m.matched);
 const funds=d.funds.filter(f=>[f.program,f.stage,f.category,f.business].join(" ").toLowerCase().includes(query.toLowerCase()));
 const link=(k:string,label:string)=><a href={"#"+k}>{label}</a>;
 const metric=(n:string,value:string|number|null,note:string)=><div key={n}><small>{n}</small><strong>{value??"—"}</strong>{note}</div>;
 const notes=Array.from(new Set(d.reviews.map(r=>r.scope))).map(k=>d.reviews.find(r=>r.scope===k)!);
 const warnings=[!fresh(h?.checked_at,Date.now(),12)&&"Monitoring stale",!h?.relay_ok&&"Check sales relay",h?.ghl!=="ok"&&"Direct GHL feed unverified",h?.google!=="ok"&&"Direct Google feed unverified",!fresh(s?.at,Date.now(),65)&&"Outreach data stale"].filter(Boolean);
 return <section className="intel">
 <header><div><small>BRIGHT OS　/　{d.today} PT</small><h1>Revenue intelligence</h1></div><button onClick={reload}>Refresh</button></header>
 <nav>{["Revenue","Funding","Weekly reviews","Experiments"].map(n=><button key={n} aria-pressed={view===n} onClick={()=>set(n)}>{n}</button>)}</nav>
 {warnings.length>0&&<aside>{warnings.join(" · ")} · {link("control","Inspect automations")}</aside>}
 {view==="Revenue"&&<>
 <div className="kpis">{metric("Active sends",sum("sent"),"Cumulative · active campaigns")}{metric("Reported replies",sum("replies"),(sum("automatic")??"—")+" automatic · "+(sum("bounces")??"—")+" bounced")}{metric("Matched reports",matches.length,month+" · "+campaigns.length+" campaigns in scope")}{metric("Creator records",d.rows.filter(r=>r.payload.kind==="creator").length,"Application and outreach records")}</div>
 <h2>What needs attention</h2>
 {sum("sent")!==null&&sum("sent")!>0&&sum("replies")===0&&<p>Hold expansion. Review inbox placement and reply capture in {link("sales","Sales")} before testing a new message.</p>}
 {!matches.length&&<p>No matched campaign outcomes for {month}. Verify a full conversion path before reallocating spend.</p>}
 {notes.slice(0,3).map(n=><p key={n.scope}><b>{n.scope} · {n.decision}</b>　{n.proposal} <small>Week of {n.week_start}</small></p>)}
 <h2>Clinic receipts · {month}</h2><div className="kpis">{d.payments.map(p=>metric(p.source,p.gross==null||p.refunds==null?"—":usd(p.gross-p.refunds),"After refunds through "+p.through))}</div>
 {!d.payments.length&&<p>No current receipts reported.</p>}
 <p>Payments and analytics events are reported separately. Neither establishes campaign revenue.</p>
 {d.traffic.map(t=><p key={t.business}>{t.business} · {t.metrics.sessions??"—"} sessions through {t.through}{t.metrics.booking_completed!=null?" · "+t.metrics.booking_completed+" booking events":""}</p>)}
 <h2>Campaign economics · {month}</h2><p>Only matched reports populate this table. A dash means unknown. {link("marketing","Open Campaign Studio")}</p>
 <div className="wide"><table><thead><tr>{["Campaign","Through","Net receipts","Acquisition cost","Contribution","Lowest measured step"].map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>
 {campaigns.map(r=>{const m=matches.find(x=>x.target===r.record_key),p=getProfile(r.payload.scope),a=m?evaluateWindow(m):null;
 return <tr key={r.record_key}><td>{r.payload.kind==="campaign"?r.payload.title:r.payload.scope}</td><td>{m?.through??"—"}</td><td>{a?cents(a.net):"—"}</td><td>{a?cents(a.cac):"—"}</td><td>{a?cents(a.contribution):"—"}</td><td>{a&&a.low>=0&&p?funnels[p.vertical][a.low+1]+" · "+a.rate?.toFixed(1)+"%":"—"}</td></tr>})}</tbody></table></div>
 <p>Outreach snapshot · {s?.at??"Unavailable"} · {h?.source_issues??"—"} source warnings · {h?.schedule_issues??"—"} schedule warnings</p></>}
 {view==="Funding"&&<><h2>Grants and startup capital</h2><input aria-label="Search funding" placeholder="Program, stage or business" value={query} onChange={e=>search(e.target.value)}/><p>{funds.length} records. Program terms are separate from verified amounts.</p>
 {funds.map(f=><article key={f.program}><small>{f.business}　/　{f.category}　/　{f.stage}</small><h3>{f.program} {f.deadline&&" · "+f.deadline}</h3>{f.next_action}<p>{f.terms}</p><p>Requested {usd(f.requested_usd)}　 Awarded {usd(f.awarded_usd)}　 Received {usd(f.received_usd)}</p><small>{f.evidence}</small></article>)}</>}
 {view==="Weekly reviews"&&<><h2>Decision history</h2><p>Recommendations require review. No automatic sending or spending.</p>{d.reviews.map(r=><article key={r.week_start+r.scope}><small>{r.week_start}　/　{r.scope}　/　{r.decision}</small><h3>{r.signal}</h3>{r.proposal}<p>Measure · {r.metric}</p><small>{r.evidence}</small></article>)}</>}
 {view==="Experiments"&&<><h2>Compare two variants</h2><p>Enter unique companies and human replies for one preplanned, completed test. Keep Pilot A unchanged. Results are for review only.</p>
 <div className="kpis">{["A companies","A replies","B companies","B replies"].map((n,i)=><label key={n}>{n}<input type="number" min={0} value={ab[i]} onChange={e=>edit(ab.map((v,j)=>i===j?e.target.value:v))}/></label>)}</div>
 <h3>{ab.every(v=>v!=="")?experiment(+ab[0],+ab[1],+ab[2],+ab[3]):"Waiting for counts"}</h3>
 <p>Minimum 50 companies per arm and 10 total replies. Overlapping 95% Wilson intervals are inconclusive. No automatic winner selection.</p>
 <h2>Lead review</h2>{["Business fit verified","Explicit interest","Permission confirmed","Suppressed or opted out"].map((n,i)=><label key={n}><input type="checkbox" checked={flags[i]} onChange={()=>toggle(flags.map((x,j)=>i===j?!x:x))}/> {n}</label>)}<h3>{leadPriority(flags[0],flags[1],flags[2],flags[3])}</h3><p>Local assessment only. No contact information is saved.</p></>}
 </section>
}