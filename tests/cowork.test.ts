import {it,expect} from "vitest";
import {parseReport,ingest} from "../src/watcher/cowork";
const sample=`---
type: completion-report
agent: Cowork
automation: "Bright OS setup session (manual)"
executed_at: 2026-12-08T16:20:00-08:00
status: partial
owner: Dr. Bright
approval_required: yes
report_file: "none"
---
## Summary of findings
Test
## Blockers
None
## Next recommended action
Review`;
it("preserves partial outcomes and approval",()=>{
 const r=parseReport(sample,Date.UTC(2027,0));
 expect(r.outcome).toBe("partial");expect(r.report).toContain("Approval required: yes");
 expect(parseReport(sample.replace("partial","completed_no_change"),Date.UTC(2027,0)).outcome).toBe("no_update");
});
it("rejects wrong agents, offsets, malformed or future notes",()=>{
 for(const x of [sample.replace("Cowork","Codex"),sample.replace("-08:00","-07:00"),sample.replace("none","../private.md"),sample.replace("Blockers","Other")])expect(()=>parseReport(x,Date.UTC(2027,0))).toThrow();
 expect(()=>parseReport(sample,0)).toThrow();
});
it("preserves the first receipt",async()=>{
 let data:unknown;
 const mock={from:()=>mock,insert:(row:unknown)=>{if(data)return {error:{code:"23505"}};data=row;return {}},select:()=>mock,eq:()=>mock,single:()=>({data})};
 await ingest(mock as never,sample);await ingest(mock as never,sample);
 await expect(ingest(mock as never,sample.replace("Test","Changed"))).rejects.toThrow("conflicting");
});