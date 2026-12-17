import {state,type SalesDashboard} from "./sales/model";
import {record} from "./marketing/model";
import {pacificToday} from "./marketing/math";

export function quickBrief(text:string){
 const q=text.trim().toLowerCase().replace(/^jarvis[, ]+/, "").replace(/[.!?]+$/, "");
 if(["/operations","operations brief","give me an operations brief"].includes(q))return "operations";
 if(["/campaigns","campaign check","check my campaigns"].includes(q))return "campaigns";
 return null;
}
export function campaignBrief(raw:unknown,now=new Date()){
 const entries=record.array().parse(raw);
 const campaigns=entries.filter(e=>e.payload.kind==="campaign");
 if(!campaigns.length)return "No campaign records found.";
 const month=pacificToday(now).slice(0,7);
 const measured=new Set(entries.flatMap(({payload:p})=>p.kind==="measurement"&&p.month===month&&p.counts[4]!==null?[p.target]:[]));
 const missing=campaigns.filter(({payload:p})=>p.kind==="campaign"&&!p.landing).length;
 const tracked=campaigns.filter(e=>measured.has(e.record_key)).length;
 const approved=campaigns.filter(({payload:p})=>p.kind==="campaign"&&p.stage==="approved").length;
 return campaigns.length+" campaigns. "+approved+" plans approved. "+missing+" missing a destination. "+tracked+" have a final conversion count this month. "+
  (missing?"Review missing links in Campaign Studio first.":tracked<campaigns.length?"Check conversion reporting next.":"Review the reported outcomes.");
}
export function operationsBrief(data:SalesDashboard,now=Date.now()){
 if(data.storageError)throw Error("Unavailable");
 const feed=data.feeds.campaigns;
 const health=state(feed,"campaigns",now);
 const stamp=feed.asOf?new Date(feed.asOf).toLocaleString("en-US",{timeZone:"America/Los_Angeles",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})+" Pacific":"unknown";
 if(!feed.value||health!=="Checked")return "Sales reporting needs review. "+health+". Last snapshot "+stamp+".";
 const rows=feed.value.rows;
 const sum=(key:"sent"|"replies"|"bounces"|"booked")=>rows.reduce((n,r)=>n+r[key],0);
 return "Instantly totals as of "+stamp+". "+sum("sent")+" emails sent, "+sum("replies")+" replies, "+sum("bounces")+" bounces and "+sum("booked")+" meetings recorded."+
 (sum("sent")>0&&!sum("replies")?" Check reply tracking and inbox placement before increasing volume.":"");
}
export async function readBrief(kind:"operations"|"campaigns"){
 const read=async(path:string)=>{
  const r=await fetch("/api/"+path,{cache:"no-store",signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error("Unavailable");
  return r.json();
 };
 const campaign=read("marketing").then(d=>campaignBrief(d.rows)).catch(()=>"Campaign data is unavailable.");
 if(kind==="campaigns")return campaign;
 const sales=read("sales").then(d=>operationsBrief(d)).catch(()=>"Sales data is unavailable.");
 return (await Promise.all([sales,campaign])).join(" ");
}
