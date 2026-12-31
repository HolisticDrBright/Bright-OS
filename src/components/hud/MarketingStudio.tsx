"use client";
import {useState,useEffect,type ReactNode} from "react";
import type {ViewCtx} from "./BrightOS";
import {profiles,getProfile,funnels,media,lifecycle,integrations,team} from "@/lib/marketing/portfolio";
import {starter,creatorStates,type Campaign,type Creator,type Measurement,type Referral,type Entry,type Payload} from "@/lib/marketing/model";
import {calculations,commission,taggedLink,referralLink,pacificToday} from "@/lib/marketing/math";
import {state,labels,feeds,sources,type SalesDashboard} from "@/lib/sales/model";
import {approvedLanding,nextStep} from "@/lib/marketing/readiness";
import "./marketing.css";
const tabs=["Campaigns","Creators & affiliates","Portfolio","Connections","Team"] as const;
const dollars=(n:number|null|undefined)=>n==null?"—":(n/100).toLocaleString("en-US",{style:"currency",currency:"USD"});
const num=(n:number|null|undefined)=>n==null?"—":n.toLocaleString("en-US");
const ratio=(n:number|null)=>n==null?"—":n.toFixed(1)+"%";
const numeric=(s:string,m=1)=>s.trim()===""?null:Math.round(Number(s)*m);
const slug=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]+/g,"-");
const keyFor=(p:Payload)=>p.kind==="measurement"||p.kind==="referral"?p.kind+":"+p.target+":"+p.month:p.kind+":"+p.scope+":"+crypto.randomUUID();
type Save=(key:string,revision:number,p:Payload)=>Promise<boolean>;
function Field({name,children}:{name:string;children:ReactNode}){return <label className="mk-field"><span>{name}</span>{children}</label>;}
function NumberField({name,value,onChange,cents=false,max}:{name:string;value:number|null;onChange:(n:number|null)=>void;cents?:boolean;max?:number}){
 return <Field name={name}><input type="number" min="0" max={max} step={cents?"0.01":"1"} value={value===null?"":value/(cents?100:1)} onChange={e=>onChange(numeric(e.target.value,cents?100:1))}/></Field>;
}
export default function MarketingStudio(ctx:ViewCtx){
 const [rows,setRows]=useState<Entry[]|null>(null),[error,fail]=useState(""),[busy,working]=useState(false),[page,nav]=useState<typeof tabs[number]>("Campaigns"),[scope,setScope]=useState("clinic"),[selected,select]=useState(""),[month,setMonth]=useState(pacificToday().slice(0,7));
 async function refresh(){try{const r=await fetch("/api/marketing",{cache:"no-store"});if(!r.ok)throw Error("Studio unavailable");const d=await r.json() as {rows:Entry[]};setRows(d.rows);fail("");}catch{fail("Could not load the latest private studio records. Retry before making changes.");}}
 useEffect(()=>{void refresh()},[]);
 const save:Save=async(k,revision,p)=>{working(true);fail("");try{const r=await fetch("/api/marketing",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({record_key:k,revision,payload:p})});const d=await r.json();if(!r.ok)throw Error(d.error||"Save failed");const row=d as Entry;setRows(before=>[...(before??[]).filter(x=>x.record_key!==k),row].sort((a,b)=>a.record_key.localeCompare(b.record_key)));select(p.kind==="campaign"||p.kind==="creator"?k:selected);return true;}catch(e){fail(e instanceof Error?e.message:"Save not confirmed");return false;}finally{working(false);}};
 const profile=getProfile(scope)!;
 const list=(rows??[]).filter(x=>x.payload.scope===scope&&x.payload.kind===(page==="Creators & affiliates"?"creator":"campaign"));
 const campaigns=(rows??[]).filter(x=>x.payload.kind==="campaign");
 const creators=(rows??[]).filter(x=>x.payload.kind==="creator");
 const entry=list.find(x=>x.record_key===selected)??list[0];
 const [newName,name]=useState("");
 const currentMeasurement=rows?.find(x=>x.record_key==="measurement:"+entry?.record_key+":"+month);
 const currentReferral=rows?.find(x=>x.record_key==="referral:"+entry?.record_key+":"+month);
 return <main className="mk"><header className="mk-header"><div><small>BRIGHT OS / MARKETING</small><h1>Campaign Studio</h1><p>Plan, approve and measure each campaign. No external publishing, messages or ad spend.</p></div><button onClick={refresh}>Refresh records</button></header>
 <nav className="mk-nav" aria-label="Campaign Studio sections">{tabs.map(t=><button key={t} aria-pressed={page===t} onClick={()=>{nav(t);select("");if(t==="Creators & affiliates")setScope("petwell")}}>{t}</button>)}</nav>
 {error&&<p className="mk-error" role="alert">{error}</p>}
 {!rows?<section>Loading private campaign records… <button onClick={refresh}>Retry</button></section>:<>
 <div className="mk-stats"><section><small>CAMPAIGNS</small><strong>{campaigns.length}</strong></section><section><small>APPROVED PLANS</small><strong>{campaigns.filter(e=>e.payload.kind==="campaign"&&e.payload.stage==="approved").length}</strong></section><section><small>CREATOR RECORDS</small><strong>{creators.length}</strong></section><section><small>MEASURED THIS MONTH</small><strong>{rows.filter(e=>e.payload.kind==="measurement"&&e.payload.month===month).length}</strong></section></div>
 <fieldset disabled={busy} className="mk-body">
 {(page==="Campaigns"||page==="Creators & affiliates")&&<>
 <div className="mk-filters"><Field name="Brand / program"><select value={scope} onChange={e=>{setScope(e.target.value);select("")}}>{profiles.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field><Field name="Record"><select value={entry?.record_key??""} onChange={e=>select(e.target.value)}><option value="" disabled>No record selected</option>{list.map(x=><option key={x.record_key} value={x.record_key}>{x.payload.kind==="campaign"?x.payload.title:x.payload.kind==="creator"?x.payload.name:""}</option>)}</select></Field>
 {page==="Campaigns"?<button onClick={()=>{const p=starter(scope);if(p)void save(keyFor(p),0,p)}}>New campaign draft</button>:<><Field name="New public creator / partner"><input value={newName} maxLength={120} onChange={e=>name(e.target.value)}/></Field><button disabled={!newName.trim()} onClick={async()=>{const p:Creator={kind:"creator",scope,name:newName,source:"",code:scope+"-"+crypto.randomUUID().slice(0,12),stage:"candidate",rateBps:scope==="petwell"?2500:null,termMonths:scope==="petwell"?12:null,basis:scope==="petwell"?"first_year_net_subscription":"unconfirmed",termsApproved:false,notes:""};if(await save(keyFor(p),0,p))name("")}}>Add candidate</button></>}
 </div>
 {page==="Campaigns"&&entry?.payload.kind==="campaign"&&<><CampaignEditor key={entry.record_key+":"+entry.revision} entry={entry} initial={entry.payload} save={save}/><section><h2>Conversion path</h2><FunnelView labels={funnels[profile.vertical]} reading={currentMeasurement?.payload.kind==="measurement"?currentMeasurement.payload:null}/><p>Channels: {profile.channels.join(" · ")}</p><p>Lifecycle: {lifecycle(profile.vertical).join(" → ")}</p><button onClick={()=>ctx.goTab("pipeline")}>Review opportunities & experiments</button></section><Field name="Reporting month (Pacific)"><input type="month" value={month} onChange={e=>e.target.value&&setMonth(e.target.value)}/></Field><MeasureEditor key={entry.record_key+":"+month+":"+currentMeasurement?.revision} target={entry.record_key} scope={scope} month={month} entry={currentMeasurement} save={save}/></>}
 {page==="Creators & affiliates"&&entry?.payload.kind==="creator"&&<><CreatorEditor key={entry.record_key+":"+entry.revision} entry={entry} initial={entry.payload} save={save} landing={approvedLanding(campaigns,scope)}/><Field name="Reporting month (Pacific)"><input type="month" value={month} onChange={e=>e.target.value&&setMonth(e.target.value)}/></Field>{entry.payload.termsApproved&&entry.payload.rateBps!==null&&(entry.payload.stage==="active_reported"||currentReferral)?<ReferralEditor key={entry.record_key+":"+month+":"+currentReferral?.revision} target={entry.record_key} scope={scope} month={month} rate={entry.payload.rateBps} entry={currentReferral} save={save}/>:<section>Referral ledger opens once the agreement and active status are confirmed. Proposed rates are not payable terms.</section>}</>}
 </>}
 {page==="Portfolio"&&<><QuantumReport month={month}/><Field name="Reporting month (Pacific)"><input type="month" value={month} onChange={e=>e.target.value&&setMonth(e.target.value)}/></Field><section><h2>Campaign economics</h2><p>{campaigns.filter(e=>e.payload.kind==="campaign"&&!e.payload.landing).length} campaigns need a destination. Select a campaign to resolve its next step.</p><p>Unknown is not zero. No portfolio totals until overlapping attribution is reconciled. Paid ROAS and CAC require matched cohorts.</p><div className="mk-scroll"><table><thead><tr>{["Campaign","Status","Next step","Through","Final conversions","Net revenue","Spend","CAC","ROAS","Contribution"].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{campaigns.map(x=>{if(x.payload.kind!=="campaign")return null;const m=rows.find(e=>e.record_key==="measurement:"+x.record_key+":"+month)?.payload;const r=m?.kind==="measurement"?m:null;const c=r?calculations(r):null;return <tr key={x.record_key}><td><button onClick={()=>{setScope(x.payload.scope);select(x.record_key);nav("Campaigns")}}>{x.payload.title}</button></td><td>{x.payload.stage}</td><td>{nextStep(x.payload,r)}</td><td>{r?.through??"—"}</td><td>{num(r?.counts[4])}</td><td>{dollars(c?.netCents)}</td><td>{dollars(r?.spendCents)}</td><td>{dollars(c?.cacCents)}</td><td>{c?.roas==null?"—":c.roas.toFixed(2)+"×"}</td><td>{dollars(c?.contributionCents)}</td></tr>})}</tbody></table></div></section></>}
 {page==="Connections"&&<><SalesCoverage/><section><h2>Source coverage</h2><p>Connection inventory as of Dec 16, 2026. This is not a live authorization or source-health test. Record the verified source, scope and coverage for each reading.</p>{integrations.map(([name,status])=><div className="mk-line" key={name}><strong>{name}</strong><span>{status}</span></div>)}<button onClick={()=>ctx.goTab("performance")}>Open live performance checks</button></section></>}
 {page==="Team"&&<section><h2>Ownership and approval</h2>{team.map(t=><div className="mk-line" key={t.owner}><strong>{t.owner}</strong><span>{t.job}</span></div>)}<p>Draft and report in Bright OS. Human approval is required before external actions. Verify acknowledgment and evidence on the board.</p><button onClick={()=>ctx.goTab("analytics")}>Review handoffs</button></section>}
 </fieldset></>}
 </main>;
}
function CampaignEditor({entry,initial,save}:{entry:Entry;initial:Campaign;save:Save}){
 const [p,set]=useState(initial);const update=<K extends keyof Campaign>(k:K,v:Campaign[K])=>set(x=>({...x,[k]:v}));
 const link=p.gates.destination&&p.gates.tracking?taggedLink(p.landing,p.scope,entry.record_key.split(":").at(-1)!,slug(p.channel),"primary"):null;
 const submit=(stage:Campaign["stage"])=>void save(entry.record_key,entry.revision,{...p,stage});
 return <section><div className="mk-line"><h2>Campaign brief</h2><strong>{initial.stage} · rev {entry.revision}</strong></div><div className="mk-grid">
 <Field name="Title"><input value={p.title} onChange={e=>update("title",e.target.value)}/></Field><Field name="Channel"><select value={p.channel} onChange={e=>update("channel",e.target.value as Campaign["channel"])}>{media.map(x=><option key={x}>{x}</option>)}</select></Field>
 <Field name="Offer"><input value={p.offer} onChange={e=>update("offer",e.target.value)}/></Field><Field name="Call to action"><input value={p.cta} onChange={e=>update("cta",e.target.value)}/></Field>
 <Field name="Public destination"><input type="url" value={p.landing} onChange={e=>update("landing",e.target.value)}/></Field><Field name="Creative asset reference (internal path)"><input value={p.asset} onChange={e=>update("asset",e.target.value)}/></Field>
 <NumberField name="Planned paid budget, USD (0 = organic)" value={p.budgetCents} onChange={n=>update("budgetCents",n)} cents/><Field name="Review by"><input type="date" value={p.due??""} onChange={e=>update("due",e.target.value||null)}/></Field></div><Field name="Draft copy"><textarea rows={4} value={p.copy} onChange={e=>update("copy",e.target.value)}/></Field>
 <h3>Approval gates</h3><div className="mk-checks">{(Object.keys(p.gates) as (keyof Campaign["gates"])[]).map(k=><label key={k}><input type="checkbox" checked={p.gates[k]} onChange={e=>update("gates",{...p.gates,[k]:e.target.checked})}/>{k}</label>)}</div>
 <Field name="Draft tracked URL (verify receipt before use)"><input readOnly value={link??""} placeholder="Confirm destination and tracking first"/></Field>
 <div className="mk-actions"><button onClick={()=>submit("draft")}>Save draft</button><button onClick={()=>submit("review")}>Submit review</button><button disabled={!["review","approved"].includes(initial.stage)||!Object.values(p.gates).every(Boolean)||p.budgetCents===null||!p.landing} onClick={()=>submit("approved")}>Approve plan</button><button onClick={()=>submit("paused")}>Record paused</button><button onClick={()=>submit("archived")}>Archive plan</button></div><p>Approval records readiness only. It does not launch, publish, send or spend. Changes to an approved brief require returning to draft.</p></section>;
}
function FunnelView({labels,reading}:{labels:readonly string[];reading:Measurement|null}){
 const r=reading?calculations(reading):null;
 return <div className="mk-funnel">{labels.map((l,i)=><div key={l}><small>{l}</small><strong>{num(reading?.counts[i])}</strong>{i>0&&<span>{r?ratio(r.rates[i-1]):"—"}</span>}</div>)}</div>;
}
function throughDate(m:string){const y=pacificToday();if(m===y.slice(0,7)){const d=new Date(y+"T00:00:00Z");d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10).startsWith(m)?d.toISOString().slice(0,10):"";}const [a,b]=m.split("-").map(Number);return new Date(Date.UTC(a,b,0)).toISOString().slice(0,10)}
function MeasureEditor({target,scope,month,entry,save}:{target:string;scope:string;month:string;entry?:Entry;save:Save}){
 const [p,set]=useState<Measurement>(entry?.payload.kind==="measurement"?entry.payload:{kind:"measurement",scope,target,month,through:throughDate(month),counts:[null,null,null,null,null],matched:false,grossCents:null,refundCents:null,spendCents:null,variableCents:null,customers:null,source:""});
 const labels=funnels[getProfile(scope)!.vertical];const result=calculations(p);const change=<K extends keyof Measurement>(k:K,v:Measurement[K])=>set(x=>({...x,[k]:v}));
 return <section><h2>Aggregate conversion reading</h2><p>Enter a single comparable month-to-date aggregate from the same campaign. Leave unavailable fields blank. Mark matched only when distinct cohorts and definitions agree.</p><div className="mk-grid"><Field name="Complete through"><input type="date" value={p.through} onChange={e=>change("through",e.target.value)}/></Field><Field name="Dated source / export reference"><input value={p.source} onChange={e=>change("source",e.target.value)}/></Field>{labels.map((l,i)=><NumberField key={l} name={l} value={p.counts[i]} onChange={n=>{const next=[...p.counts] as Measurement["counts"];next[i]=n;change("counts",next)}}/>)}<NumberField name="Verified new paying customers" value={p.customers} onChange={n=>change("customers",n)}/>{(["grossCents","refundCents","spendCents","variableCents"] as const).map((k,i)=><NumberField key={k} name={["Gross revenue USD","Refunds USD","Ad spend USD","Other variable costs USD"][i]} cents value={p[k]} onChange={n=>change(k,n)}/>)}</div><label className="mk-toggle"><input type="checkbox" checked={p.matched} onChange={e=>change("matched",e.target.checked)}/>Matched unique cohorts and attribution</label><div className="mk-funnel">{[["Net revenue",dollars(result.netCents)],["CAC",dollars(result.cacCents)],["ROAS",result.roas==null?"—":result.roas.toFixed(2)+"×"],["Contribution",dollars(result.contributionCents)]].map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div><button onClick={()=>void save(keyFor(p),entry?.revision??0,p)}>Save verified aggregate</button></section>;
}
function CreatorEditor({entry,initial,save,landing}:{entry:Entry;initial:Creator;save:Save;landing:string}){
 const [p,set]=useState(initial);const update=<K extends keyof Creator>(k:K,v:Creator[K])=>set(x=>({...x,[k]:v}));
 return <section><h2>Creator and affiliate review</h2><div className="mk-grid"><Field name="Public name"><input value={p.name} onChange={e=>update("name",e.target.value)}/></Field><Field name="Public research source"><input type="url" value={p.source} onChange={e=>update("source",e.target.value)}/></Field><Field name="Stage"><select value={p.stage} onChange={e=>update("stage",e.target.value as Creator["stage"])}>{creatorStates.map(s=><option key={s}>{s}</option>)}</select></Field><Field name="Referral code (fixed)"><input readOnly value={p.code}/></Field><Field name="Commission basis"><select disabled={initial.termsApproved} value={p.basis} onChange={e=>update("basis",e.target.value as Creator["basis"])}>{["unconfirmed","first_year_net_subscription","eligible_net_collections","approved_flat_terms"].map(x=><option key={x}>{x}</option>)}</select></Field><NumberField name="Proposed / agreed basis points (2500 = 25%)" value={p.rateBps} max={10000} onChange={n=>update("rateBps",n)}/><NumberField name="Duration months" value={p.termMonths} max={120} onChange={n=>update("termMonths",n)}/></div><Field name="Review notes (no personal contact details)"><textarea value={p.notes} onChange={e=>update("notes",e.target.value)}/></Field><label className="mk-toggle"><input type="checkbox" checked={p.termsApproved} disabled={initial.termsApproved} onChange={e=>update("termsApproved",e.target.checked)}/>Signed agreement terms verified by owner</label><Field name="Draft referral URL (requires tested tracking)"><input readOnly value={referralLink(landing,p.code)??""} placeholder="Verified public product destination required"/></Field><button onClick={()=>void save(entry.record_key,entry.revision,p)}>Save creator review</button><p>No outreach, link activation, agreement execution or payment occurs here. Keep material connection disclosures clear and validate attribution before sharing.</p></section>;
}
function ReferralEditor({target,scope,month,rate,entry,save}:{target:string;scope:string;month:string;rate:number;entry?:Entry;save:Save}){
 const [p,set]=useState<Referral>(entry?.payload.kind==="referral"?entry.payload:{kind:"referral",scope,target,month,through:throughDate(month),clicks:null,customers:null,eligibleCents:null,paidCents:null,rateBps:rate,source:""});const c=commission(p.eligibleCents,p.rateBps,p.paidCents);
 return <section><h2>Referral ledger · {p.rateBps/100}% verified terms</h2><div className="mk-grid"><Field name="Through (complete Pacific day)"><input type="date" value={p.through} onChange={e=>set({...p,through:e.target.value})}/></Field><Field name="Dated reconciliation source"><input value={p.source} onChange={e=>set({...p,source:e.target.value})}/></Field>{(["clicks","customers","eligibleCents","paidCents"] as const).map((k,i)=><NumberField key={k} name={["Attributed clicks","Verified customers","Eligible net revenue USD","Confirmed paid USD"][i]} cents={i>1} value={p[k]} onChange={n=>set({...p,[k]:n})}/>)}</div><p>Calculated commission: <strong>{dollars(c.earned)}</strong> · outstanding: <strong>{dollars(c.outstanding)}</strong>. No payment instruction is created.</p><button onClick={()=>void save(keyFor(p),entry?.revision??0,p)}>Save reconciled ledger</button></section>;
}

function SalesCoverage(){
 const [data,setData]=useState<SalesDashboard|null>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  let active=true;
  const control=new AbortController();
  async function read(){
   try{
    const res=await fetch("/api/sales",{cache:"no-store",signal:control.signal});
    if(!res.ok)throw Error();
    const result:SalesDashboard=await res.json();
    if(result.storageError||!result.feeds?.campaigns)throw Error();
    if(active){setData(result);setFailed(false)}
   }catch{if(active){setData(null);setFailed(true)}}
  }
  void read();
  const timer=setInterval(read,60000);
  return ()=>{active=false;clearInterval(timer);control.abort()};
 },[]);
 if(!data)return <section role="status">{failed?"Sales checks unavailable. Retrying in one minute.":"Checking sales sources…"}</section>;
 const f=data.feeds.campaigns;
 return <section><h2>Sales source health</h2>
 {sources.map(k=><div className="mk-line" key={k}><strong>{feeds[k]}</strong><span>{state(data.feeds[k],k,Date.now())}</span></div>)}
 {f.value&&f.asOf&&<><h2>Instantly campaign totals</h2><p>Last successful snapshot {new Date(f.asOf).toLocaleString("en-US",{timeZone:"America/Los_Angeles"})} PT. Provider totals include follow-ups. Bookings and wins reflect Instantly status only. No revenue is attributed here.</p>
 <div className="mk-scroll"><table><thead><tr>{["Campaign","Sent","Replies","Bounces","Meetings","Won"].map(h=><th key={h}>{h}</th>)}</tr></thead>
 <tbody>{f.value.rows.map(row=><tr key={row.key}><td>{labels[row.key]}</td>{(["sent","replies","bounces","booked","won"] as const).map(k=><td key={k}>{num(row[k])}</td>)}</tr>)}</tbody></table></div></>}
 </section>;
}

function QuantumReport({month}:{month:string}){
 const [counts,setCounts]=useState<Record<string,number>|null>(null)
 const [note,setNote]=useState("No snapshot loaded. Select the private quantum-counts.json export.")
 const channels=["instagram","youtube","email","partner","seo","tiktok","direct"]
 const actions=["visit","start","finish","ios","android"]
 async function read(file:File){
  setCounts(null)
  try{
   if(file.size>2000000)throw Error()
   const data=JSON.parse(await file.text())
   if(!data||Array.isArray(data)||typeof data!=="object"||!Object.entries(data).every(([k,n])=>/^\d{4}-\d\d-\d\d\|(instagram|youtube|email|partner|seo|tiktok|direct)\|(visit|start|finish|ios|android)$/.test(k)&&typeof n==="number"&&Number.isSafeInteger(n)&&n>=0&&n<1e10))throw Error()
   setCounts(data);setNote("Local snapshot • UTC days • repeat actions included. Clicks do not confirm installs.")
  }catch{setNote("Invalid aggregate file. Choose the unmodified JSON export.")}
 }
 return <section><h2>Quantum Mind · organic launch</h2>
 <p>Paid media on hold · Professional restricted to fictional cases. Verify each destination before sharing.</p>
 <div className="mk-line">{["sleep","confidence","social-anxiety","weight-loss","quit-smoking","professional.html"].map(path=><a key={path} href={"https://quantummindapp.com/"+path+(path.endsWith(".html")?"":"/")} target="_blank" rel="noreferrer">{path.replace(".html","")}</a>)}</div>
 <label>Import website counts <input type="file" accept=".json" onChange={e=>{const f=e.target.files?.[0];if(f)void read(f);e.target.value=""}}/></label>
 <p role="status">{note}</p>
 {counts&&<div style={{overflowX:"auto"}}><table><caption>{month} · preview activity</caption><thead><tr>{["Source","Visits","Starts","Finishes","iOS clicks","Android clicks"].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>
 {channels.map(c=><tr key={c}><td>{c}</td>{actions.map(a=>{const hits=Object.entries(counts).filter(([k])=>k.startsWith(month+"-")&&k.endsWith("|"+c+"|"+a));return <td key={a}>{hits.length?hits.reduce((n,[,v])=>n+v,0):"—"}</td>})}</tr>)}
 </tbody></table></div>}</section>
}
