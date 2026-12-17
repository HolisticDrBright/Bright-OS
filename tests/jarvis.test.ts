import {it,expect,vi,afterEach} from "vitest";
import {quickBrief,campaignBrief,readBrief,operationsBrief} from "../src/lib/jarvis";
import {starter} from "../src/lib/marketing/model";
import type {SalesDashboard} from "../src/lib/sales/model";
afterEach(()=>vi.unstubAllGlobals());
it("only routes exact briefing commands",()=>{
 expect(quickBrief("Jarvis, check my campaigns.")).toBe("campaigns");
 expect(quickBrief("Operations brief")).toBe("operations");
 expect(quickBrief("check my campaigns and launch")).toBeNull();
});
it("counts plans without reading draft copy",()=>{
 const r=campaignBrief([{record_key:"campaign:petwell:test",revision:1,recorded_at:new Date().toISOString(),payload:{...starter("petwell"),landing:"",copy:"Private copy"}}]);
 expect(r).toContain("1 missing");expect(r).not.toContain("Private copy");
});
it("does not pass stale data off as current",()=>{
 const data={feeds:{campaigns:{value:{rows:[]},success:"2020-01-01",asOf:"2020-01-01"}}} as unknown as SalesDashboard;
 expect(operationsBrief(data)).toContain("overdue");
});
it("preserves partial results without invented totals",async()=>{
 vi.stubGlobal("fetch",async(path:string)=>path==="/api/sales"?new Response(null,{status:503}):Response.json({rows:[]}));
 expect(await readBrief("operations")).toBe("Sales data is unavailable. No campaign records found.");
});
