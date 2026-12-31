import {expect,it} from "vitest";
import {approvedLanding,nextStep,campaignBlockers,portfolioReadiness} from "../src/lib/marketing/readiness";
import {starter,type Entry,type Campaign} from "../src/lib/marketing/model";
const campaign:Campaign={...starter("petwell")!,stage:"approved",landing:"https://example.com/petwell/",budgetCents:0,gates:{destination:true,tracking:true,creative:true,policy:true,launch:true}};
const row=(p:Partial<Campaign>={}):Entry=>({payload:{...campaign,...p},record_key:"campaign:petwell:example",recorded_at:"2026-12-01T00:00:00Z",revision:1});
it("requires a unique verified destination in the selected scope",()=>{
 expect(approvedLanding([row(),row()],"petwell")).toBe(campaign.landing);
 expect(approvedLanding([row(),row({landing:"https://example.com/other"})],"petwell")).toBe("");
 expect(approvedLanding([row()],"clinic")).toBe("");
 expect(approvedLanding([row({stage:"draft"})],"petwell")).toBe("");
 expect(approvedLanding([row({gates:{...campaign.gates,tracking:false}})],"petwell")).toBe("");
});
it("distinguishes paused campaigns, missing URLs and missing measurements",()=>{
 expect(nextStep({...campaign,stage:"paused"},null)).toBe("On hold");
 expect(nextStep(starter("petwell")!,null)).toBe("Add destination");
 expect(nextStep(campaign,null)).toBe("Record results");
});
it("fails closed for each missing approval gate and unknown budget",()=>{
 for(const gate of ["destination","tracking","policy","creative","launch"] as const){
  const p={...campaign,gates:{...campaign.gates,[gate]:false}};
  expect(approvedLanding([row(p)],"petwell")).toBe("");
  expect(campaignBlockers(p).length).toBeGreaterThan(0);
  expect(nextStep(p,null)).not.toBe("Record results");
 }
 for(const budgetCents of [null,-1,1.5]){
  const p={...campaign,budgetCents};
  expect(approvedLanding([row(p)],"petwell")).toBe("");
  expect(nextStep(p,null)).toBe("Confirm budget");
 }
 expect(nextStep({...campaign,stage:"draft"},null)).toBe("Review plan");
 expect(nextStep({...campaign,stage:"archived"},null)).toBe("On hold");
});
it("reports unready and absent scopes without manufacturing verified campaigns",()=>{
 expect(portfolioReadiness([row(),row({stage:"draft"})],["petwell","clinic","petwell"])).toEqual([
  {scope:"petwell",campaigns:2,approved:1,unready:1},
  {scope:"clinic",campaigns:0,approved:0,unready:0}
 ]);
});
