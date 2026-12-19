import { getHumanActor } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError,json } from "@/lib/http";
import { record } from "@/lib/marketing/model";
import { todayPT } from "@/lib/business-metrics";
export const dynamic="force-dynamic";
export async function GET(){
 if(!(await getHumanActor()))return apiError(401,"Operator required");
 try{
 const db=createAdminClient(), today=todayPT(), month=today.slice(0,7);
 const [m,f,r,p,b,s,i]=await Promise.all([
 db.from("bright_marketing_latest").select("record_key,revision,recorded_at,payload").limit(1000),
 db.from("bright_funding_pipeline").select("program,business,category,stage,deadline,terms,next_action,requested_usd,awarded_usd,received_usd,evidence").order("deadline",{nullsFirst:false}).limit(500),
 db.from("bright_growth_reviews").select("week_start,scope,signal,proposal,decision,evidence,metric").order("week_start",{ascending:false}).order("scope").limit(100),
 db.from("bright_pulses").select("checked_at,relay_ok,ghl,google,source_issues,schedule_issues").order("checked_at",{ascending:false}).limit(1),
 db.from("bright_business_latest").select("source,payload").eq("month",month).in("source",["jane","practice_better"]),
 db.from("bright_sales_latest").select("as_of,issue,metrics").eq("source","campaigns").maybeSingle(),
 db.from("bright_indicator_latest").select("business,feed,through,metrics").eq("period","month").eq("day",month+"-01").eq("feed","ga4")
 ]);
 if([m,f,r,p,b,s,i].some(x=>x.error)||!m.data||m.data.length>=1000||!f.data||f.data.length>=500)throw Error();
 const sales=s.data?.metrics?.rows;
 return json({today,rows:record.array().parse(m.data),funds:f.data,reviews:r.data,health:p.data?.[0],payments:b.data?.map(x=>({source:x.source,through:x.payload.through,gross:x.payload.metrics.gross_usd,refunds:x.payload.metrics.refunds_usd})),traffic:i.data,
 sales:s.data&&!s.data.issue&&Array.isArray(sales)?{at:s.data.as_of,rows:sales.filter(x=>x.status===1).map(x=>({name:x.key,sent:x.sent,replies:x.replies,bounces:x.bounces,automatic:x.automatic}))}:null},{headers:{"Cache-Control":"private, no-store"}});
 }catch{return apiError(503,"Intelligence data incomplete. Check access and migrations.")}
}