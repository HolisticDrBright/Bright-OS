import {it,expect,vi} from "vitest";
import {classify,division,scan} from "../src/watcher/instantly";
import {suggest,type Work} from "../src/components/hud/executiveData";
it("scopes campaigns",()=>{
 expect(division("BDS - Trades","1")).toBe("Bright Digital");
 expect(division("Corporate Wellness - W2","1")).toBe("Corporate Wellness");
 expect(division("Executive_Wellness","1")).toBe("Executive Wellness");
 expect(division("Other","1")).toBeUndefined();
});
it("prioritizes suppression over buying language",()=>{
 expect(classify({body:{text:"Interested? Remove me"}})).toContain("Opt-out");
 expect(classify({body:{text:"not interested"}})).toBe("Declined");
 expect(classify({body:{text:"Pricing please"}})).toBe("Possible interest");
 expect(classify({is_auto_reply:true})).toContain("Automated");
});
it("routes without overriding explicit owners",()=>{
 const t={title:"fix API"} as Work;
 expect(suggest(t,"Unassigned")).toBe("Codex");
 expect(suggest(t,"Cowork")).toBe("Cowork");
 expect(suggest({...t,title:"approve API deployment"},"Unassigned")).toBe("Dr. Bright");
});
it("only reads Instantly and excludes raw messages from storage",async()=>{
 vi.stubEnv("INSTANTLYAI_API","dummy");
 const get=vi.fn(async(url:string,options:RequestInit)=>{expect(options.method).toBe("GET");return Response.json({items:url.includes("campaigns?")?[{id:"c",name:"BDS"}]:[{campaign_id:"c",ue_type:2,id:"secret-id",timestamp_email:new Date().toISOString(),body:{text:"pricing private"}}]})});
 vi.stubGlobal("fetch",get);
 const rpc=vi.fn(()=>({error:null})),upsert=vi.fn(()=>({error:null}));
 try{await scan({rpc,from:()=>({upsert})} as never);expect(rpc).toHaveBeenCalledOnce();expect(JSON.stringify(rpc.mock.calls)).not.toMatch(/private|secret-id/);expect(get).toHaveBeenCalledTimes(2)}finally{vi.unstubAllGlobals();vi.unstubAllEnvs()}
});