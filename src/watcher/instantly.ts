import {createHash} from "node:crypto";
import type {SupabaseClient} from "@supabase/supabase-js";
const groups=["Bright Digital","Corporate Wellness","Executive Wellness"] as const;
type Group=typeof groups[number];
type Row=Record<string,unknown>;
export function division(name:string,id:string):Group|undefined{
 const clean=name.replace(/[_-]/g," ");
 const explicit=groups.filter(g=>(process.env["INSTANTLY_"+g.toUpperCase().replace(" ","_")+"_IDS"]||"").split(",").includes(id));
 if(explicit.length)return explicit.length===1?explicit[0]:undefined;
 if(id==="510193f1-367d-4f36-bc2b-facbd9bb5eeb")return "Bright Digital";
 if(id==="25098f5c-e78d-4a11-88ca-6ca0c046604d")return "Corporate Wellness";
 const matched=groups.filter((_,i)=>[/\b(bright digital|bds)\b/i,/\b(corporate wellness|corp wellness)\b(?!\s+executives?\b)/i,/\b(exec(utive)? wellness|(corp|corporate) wellness\s+executives?)\b/i][i].test(clean));
 return matched.length===1?matched[0]:undefined;
}
export function classify(e:Row){
 const body=e.body as {text?:string}|undefined;
 const text=String(body?.text||e.content_preview||"").split(/(?:^|\n)\s*(?:>|On .+wrote:|From:|-----Original|Begin forwarded message:)/i)[0].slice(0,2500);
 if(e.is_auto_reply||/\b(out of (the )?office|automatic (reply|response)|undeliverable|delivery status notification|auto.reply|mail delivery (failed|subsystem)|address not found|no longer (with|at) (the |this )?(company|organization))\b/i.test(String(e.subject)+" "+text))return "Automated / bounce";
 if(/^\s*stop[.!\s]*$|\b(unsubscribe|remove (me|us)|stop (emailing|contacting|sending)|do not (email|contact)|don['’]t (email|contact)|opt[- ]?out)\b/i.test(text))return "Opt-out · check suppression";
 if(/\b(not interested|no interest|no[ ,]+thanks|no[ ,]+thank you|not a (good )?fit|not looking|not (right )?now|not at this time|no need)\b/i.test(text))return "Declined";
 if(/\b(book a|schedule|available for|let.s (talk|meet)|send (me |us )?(a |your )?(link|calendar)|pricing|how much|interested|more info(?:rmation)?)\b/i.test(text))return "Possible interest";
 return "Needs review";
}
async function request(endpoint:string,params:Record<string,string>){
 const token=process.env.INSTANTLYAI_API||process.env.INSTANTLY_API_KEY;
 if(!token)throw Error("Missing API key");
 const res=await fetch("https://api.instantly.ai/api/v2/"+endpoint+"?"+new URLSearchParams(params),{
  method:"GET",redirect:"error",signal:AbortSignal.timeout(15000),headers:{Authorization:"Bearer "+token}});
 if(!res.ok)throw Error("Instantly HTTP "+res.status);
 return await res.json();
}
async function page(endpoint:string,params:Record<string,string>){
 const data=await request(endpoint,params);
 if(!Array.isArray(data.items))throw Error("Unexpected response");
 return data as {items:Row[];next_starting_after?:string};
}
export async function scan(db:SupabaseClient){
 const details:Record<string,string>={};
 const since=Date.now()-30*86400000;
 const counts=new Map<Group,number>();
 const issues=new Set<Group>();
 const campaigns:Row[]=[];
 try{
  let cursor="";
  for(let i=0;i<5;i++){
   const r=await page("campaigns",{limit:"100",...(cursor?{starting_after:cursor}:{})});
   campaigns.push(...r.items);cursor=r.next_starting_after||"";
   if(!cursor)break;
  }
  if(cursor)details.coverage="Campaign list truncated";
  for(const campaign of campaigns){
   const id=String(campaign.id||"");
   if(!id)continue;
   const g=division(String(campaign.name),id);
   if(!g)continue;
   counts.set(g,(counts.get(g)||0)+1);
   let after="";
   try{
    for(let i=0;i<3;i++){
     const r=await page("emails",{campaign_id:id,email_type:"received",limit:"10",...(after?{starting_after:after}:{})});
     for(const e of r.items){
      if(e.campaign_id!==id||Number(e.ue_type)!==2){issues.add(g);continue}
      const time=Date.parse(String(e.timestamp_email||e.timestamp_created));
      if(!Number.isFinite(time)||!e.id){issues.add(g);continue}
      if(time<since)continue;
      const k=createHash("sha256").update(id+":"+String(e.thread_id||e.id)).digest("hex");
      const {error}=await db.rpc("bright_inbound",{k,d:g,t:new Date(time).toISOString(),c:classify(e)});
      if(error)throw Error("Storage error");
     }
     after=r.next_starting_after||"";
     if(!after)break;
    }
    if(after)issues.add(g);
   }catch(e){issues.add(g);details[g]=safeError(e)}
  }
  if(issues.size){
   try{
    const rows:Row[]=await request("campaigns/analytics",{});
    if(!Array.isArray(rows))throw Error("Unexpected response");
    for(const g of issues){
     const ids=campaigns.filter(c=>division(String(c.name),String(c.id))===g).map(c=>c.id);
     const counts=ids.map(id=>rows.filter(r=>r.campaign_id===id));
     const valid=counts.every(a=>a.length===1&&Number.isSafeInteger(a[0].reply_count)&&Number(a[0].reply_count)>=0);
     const summary=valid?counts.reduce((n,a)=>n+Number(a[0].reply_count),0)+" recorded replies (all time)":"incomplete analytics";
     details[g]="Partial · "+(details[g]||"incomplete inbox")+" · "+summary+" · verify inbox";
    }
   }catch{details.fallback="Analytics unavailable · verify inbox"}
  }
  for(const g of groups)details[g]??=issues.has(g)?"Partial · verify coverage":counts.has(g)?counts.get(g)+" campaigns checked":"Unmatched · configure campaign IDs";
 }catch(e){details.error=safeError(e)}
 const {error}=await db.from("outreach_monitor").upsert({id:1,checked_at:new Date().toISOString(),details});
 if(error)throw Error("Monitor write failed");
}
function safeError(e:unknown){
 if(e instanceof Error&&e.name==="TimeoutError")return "Request timed out";
 const msg=e instanceof Error?e.message:"";
 return /^(Instantly HTTP \d{3}|Missing API key|Storage error|Unexpected response)$/.test(msg)?msg:"Connection failed";
}
export function watchInstantly(db:SupabaseClient){
 let busy=false;
 async function run(){
  if(busy)return;
  busy=true;
  try{await scan(db)}catch{console.warn("Outreach check failed")}finally{busy=false}
 }
 void run();return setInterval(()=>void run(),30*60000);
}