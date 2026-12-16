import { getHumanActor } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, json } from "@/lib/http";
import { record, submission, validateKey, immutable } from "@/lib/marketing/model";
export const dynamic = "force-dynamic";
const fields = "record_key,revision,recorded_at,payload";
const cache = {headers:{"Cache-Control":"private,no-store"}};
export async function GET(){
 if(!(await getHumanActor()))return apiError(401,"Operator required");
 try {
  const {data,error}=await createAdminClient().from("bright_marketing_latest").select(fields).order("record_key").limit(1000);
  if(error||!data||data.length>=1000)throw Error("Incomplete");
  return json({rows:record.array().parse(data)},cache);
 } catch {return apiError(503,"Studio records unavailable or incomplete. Check connection and migration.");}
}
export async function POST(req:Request){
 if(!(await getHumanActor()))return apiError(401,"Operator required");
 if(req.headers.get("sec-fetch-site")!=="same-origin"||req.headers.get("content-type")?.split(";")[0]!=="application/json")return apiError(403,"Same origin required");
 const raw=await req.text();if(raw.length>16000)return apiError(413,"One record at a time");
 const input=submission.safeParse(await Promise.resolve().then(()=>JSON.parse(raw)).catch(()=>null));
 if(!input.success)return apiError(400,"Check required fields, approval gates and aggregate counts.");
 const {record_key,revision,payload}=input.data;
 if(!validateKey(record_key,payload))return apiError(400,"Invalid record key or complete Pacific reporting window.");
 try{
  const db=createAdminClient();
  const read=async(k:string)=>{
   const {data,error}=await db.from("bright_marketing_latest").select(fields).eq("record_key",k).maybeSingle();
   if(error)throw error;
   return data?record.parse(data):null;
  };
  const prev=await read(record_key);
  if((prev?.revision??0)!==revision)return apiError(409,"Stale revision. Refresh and compare.");
  if(prev&&!immutable(prev.payload,payload))return apiError(409,"Approval, scope, terms or period conflict. Review this record.");
  if(payload.kind==="campaign"){
   if(!prev&&payload.stage!=="draft")return apiError(400,"Start with a draft.");
   if(payload.stage==="approved"&&prev?.payload.kind==="campaign"&&!["review","approved"].includes(prev.payload.stage))return apiError(400,"Submit for review first.");
   if(payload.stage==="approved"&&prev?.payload.kind==="campaign"&&prev.payload.stage==="review"){
    const {stage:a,gates:g,budgetCents:b,...p}=prev.payload,{stage:c,gates:h,budgetCents:d,...q}=payload;
    if(JSON.stringify(p)!==JSON.stringify(q))return apiError(409,"Resubmit edited campaign details before approval.");
   }
  }
  if(payload.kind==="creator"&&!prev&&(payload.stage!=="candidate"||payload.termsApproved))return apiError(400,"Start as an unapproved candidate.");
  if(payload.kind==="measurement"||payload.kind==="referral"){
   const target=await read(payload.target);
   if(!target||target.payload.scope!==payload.scope)return apiError(400,"Matching target required.");
   if(payload.kind==="measurement"&&target.payload.kind!=="campaign")return apiError(400,"Matching campaign required.");
   if(payload.kind==="referral"&&(target.payload.kind!=="creator"||!target.payload.termsApproved||target.payload.rateBps!==payload.rateBps||(!prev&&target.payload.stage!=="active_reported")))return apiError(400,"Approved active creator terms required.");
  }
  const {data,error}=await db.from("bright_marketing_records").insert({record_key,revision:revision+1,payload}).select(fields).single();
  if(error?.code==="23505")return apiError(409,"Newer revision or duplicate creator code. Refresh.");
  if(error||!data)throw Error("Unconfirmed write");
  return json(record.parse(data),cache);
 }catch{return apiError(503,"Save not confirmed. Refresh before retrying.");}
}
