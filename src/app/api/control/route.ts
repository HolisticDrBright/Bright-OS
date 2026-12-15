import {groupJobs} from "@/components/hud/health";
import { getHumanActor } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { json,apiError } from "@/lib/http";
import { z } from "zod";
export const dynamic="force-dynamic";

export async function GET(){
 if(!await getHumanActor()) return apiError(401,"Operator required");
 const db=createAdminClient();
 const [jobs,notes,decisions,manual]=await Promise.all([
  db.from("bright_control").select("*").order("next_at"),
  db.from("tasks").select("title,status,obsidian_path,frontmatter,created_at").not("frontmatter->>relay_to","is",null).order("created_at",{ascending:false}).limit(500),
  db.from("decisions").select("title,created_at").in("status",["pending","discuss"]).order("created_at"),
  db.from("bright_manual_reports").select("*").order("ran_at",{ascending:false}).limit(3)
 ]);
 if(manual.error||jobs.error||notes.error||decisions.error) return apiError(503,"Control data unavailable");
 return json({manual:manual.data,jobs:groupJobs(jobs.data),notes:notes.data,decisions:decisions.data,asOf:new Date().toISOString()},{headers:{"Cache-Control":"private, no-store"}});
}

const receipt=z.object({slug:z.string().regex(/^[a-z0-9-]+$/),ran_at:z.string().datetime(),outcome:z.enum(["completed","failed","no_update","partial"]),report:z.string().trim().min(1).max(3000)});
export async function POST(req:Request){
 if(!await getHumanActor()) return apiError(401,"Operator required");
 if(req.headers.get("sec-fetch-site")!=="same-origin"||!req.headers.get("content-type")?.startsWith("application/json")) return apiError(403,"Same origin required");
 const entry=receipt.safeParse(await req.json().catch(()=>null));
 if(!entry.success||Date.parse(entry.data.ran_at)>Date.now()+60000) return apiError(400,"Invalid receipt");
 const {error}=await createAdminClient().from("bright_runs").insert({...entry.data,report:"Operator log · "+entry.data.report});
 return error?apiError(409,"Could not record receipt"):json({ok:true});
}