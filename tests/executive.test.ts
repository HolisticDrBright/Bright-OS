import {it,expect} from "vitest";
import {subscription,summarize,type Snapshot,type Work} from "../src/components/hud/executiveData";
const base:Snapshot={now:"2026-12-09T17:00:00Z",jobs:[],tasks:[],people:[],decisions:[],brands:[],findings:[],metered:null,count:0,limited:false};
const task=(id:string,status="assigned")=>({id,status,title:id,due_at:null,agent_id:null,brand_id:null,obsidian_path:null,updated_at:base.now,frontmatter:{relay_to:"VA"}} as Work);
it("keeps empty data honest",()=>{expect(summarize(base).priorities).toEqual([]);expect(subscription.toFixed(2)).toBe("69.23")});
it("excludes archived work and reports from VA assignments",()=>{
 const s=summarize({...base,tasks:[task("a"),task("b","verified"),{...task("c"),obsidian_path:"Tasks/Relay-report-bds-date.md"}]});
 expect(s.va.map(t=>t.id)).toEqual(["a"]);
});
it("ranks failures first, deduplicates approvals and caps priorities",()=>{
 const s=summarize({...base,decisions:[{title:"sign",task_id:"a",created_at:base.now}],tasks:[task("a"),task("b"),task("e"),task("f"),task("c","failed"),{...task("d"),due_at:"2026-12-01"}]});
 expect(s.priorities.map(p=>p.title)).toEqual(["c","sign","d","b","e"]);
});
it("assigns by database owner before relay labels",()=>{
 const s=summarize({...base,people:[{id:"1",name:"CODEX"}],tasks:[{...task("x"),agent_id:"1"}]});
 expect(s.va).toHaveLength(0);expect(s.engineering).toHaveLength(1);
});