import {expect,it} from "vitest";
import {approvedLanding,nextStep} from "../src/lib/marketing/readiness";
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