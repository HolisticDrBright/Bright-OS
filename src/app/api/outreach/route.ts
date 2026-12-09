import {getHumanActor} from "@/lib/auth";
import {createAdminClient} from "@/lib/supabase/admin";
import {json,apiError} from "@/lib/http";
import {z} from "zod";
export const dynamic="force-dynamic";
export async function GET(){
 if(!await getHumanActor())return apiError(401,"Operator required");
 const db=createAdminClient();
 const [monitor,rows]=await Promise.all([
 db.from("outreach_monitor").select("checked_at,details").eq("id",1).maybeSingle(),
 db.from("outreach_review").select("*",{count:"exact"}).order("received_at",{ascending:false}).limit(500)]);
 if(monitor.error||rows.error)return apiError(503,"Unavailable");
 return json({monitor:monitor.data,rows:rows.data,total:rows.count},{headers:{"Cache-Control":"private,no-store"}});
}
const schema=z.object({key:z.string().regex(/^[0-9a-f]{64}$/),at:z.string().datetime({offset:true}),stage:z.enum(["review","handled","booked","won","closed"]),amount:z.number().nonnegative().max(9999999999).nullable()});
export async function POST(req:Request){
 if(!await getHumanActor())return apiError(401,"Operator required");
 if(req.headers.get("sec-fetch-site")!=="same-origin"||!req.headers.get("content-type")?.startsWith("application/json"))return apiError(403,"Forbidden");
 const result=schema.safeParse(await req.json().catch(()=>null));
 if(!result.success)return apiError(400,"Invalid update");
 const {key,at,stage,amount}=result.data;
 if((stage==="won")!==(amount!==null))return apiError(400,"Check amount");
 const {error}=await createAdminClient().from("outreach_review").update({stage,revenue:amount,reviewed_at:stage==="review"?null:new Date().toISOString()}).eq("thread_key",key).eq("received_at",at).select("stage").single();
 return error?apiError(409,"Refresh thread"):json({ok:true});
}