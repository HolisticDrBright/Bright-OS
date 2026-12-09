import {getHumanActor} from "@/lib/auth";
import {createAdminClient} from "@/lib/supabase/admin";
import {json,apiError} from "@/lib/http";
import type {Finding,Snapshot} from "@/components/hud/executiveData";
export const dynamic="force-dynamic";
export async function GET(){
 if(!await getHumanActor())return apiError(401,"Operator required");
 const db=createAdminClient(), now=new Date();
 const since=new Date(+now-604800000).toISOString();
 const [jobs,tasks,people,decisions,brands,manual,cost]=await Promise.all([
  db.from("bright_control").select("*").order("next_at"),
  db.from("tasks").select("id,title,status,due_at,agent_id,brand_id,obsidian_path,frontmatter,updated_at",{count:"exact"}).order("updated_at",{ascending:false}).limit(500),
  db.from("agents").select("id,name"),
  db.from("decisions").select("title,task_id,created_at").eq("status","pending").order("created_at"),
  db.from("brands").select("id,name,revenue_wtd,spend_wtd").order("name"),
  db.from("bright_manual_reports").select("*").order("ran_at",{ascending:false}).limit(1),
  db.from("agent_sessions").select("cost_usd",{count:"exact"}).gte("started_at",since).lte("started_at",now.toISOString()).limit(1000)
 ]);
 if(jobs.error||tasks.error||people.error||decisions.error||brands.error||manual.error||cost.error)
  return apiError(503,"Incomplete executive snapshot");
 const findings:Finding[]=manual.data.map(m=>({owner:"Cowork",title:"Manual setup · "+m.outcome,at:m.ran_at,body:m.report}));
 for(const j of jobs.data){
  const relay=tasks.data.find(t=>t.obsidian_path?.startsWith("Tasks/Relay-report-"+j.slug+"-")&&t.frontmatter?.relay_text);
  const newer=relay&&(!j.report_at||Date.parse(relay.updated_at)>Date.parse(j.report_at));
  const body=newer?relay.frontmatter.relay_text:j.latest_report;
  if(body)findings.push({owner:j.owner,title:j.slug==="bds"?"Bright Digital leads":j.slug==="grants"?"Grant opportunities":j.title,at:newer?relay.updated_at:j.report_at,body:String(body).slice(0,12000)});
 }
 findings.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
 const snapshot:Snapshot={now:now.toISOString(),jobs:jobs.data,tasks:tasks.data.map(t=>({...t,frontmatter:{relay_to:t.frontmatter?.relay_to,category:t.frontmatter?.category,opportunity:t.frontmatter?.opportunity}})),people:people.data,decisions:decisions.data,brands:brands.data,findings,
 count:cost.count??cost.data.length,limited:(tasks.count??0)>tasks.data.length,
 metered:cost.data.length&&cost.count===cost.data.length&&cost.data.every(c=>c.cost_usd!=null)?cost.data.reduce((s,c)=>s+Number(c.cost_usd),0):null};
 return json(snapshot,{headers:{"Cache-Control":"private, no-store"}});
}