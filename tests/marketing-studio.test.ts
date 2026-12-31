import {describe,expect,it} from "vitest";
import {profiles,isRetired,funnels,campaignFunnel,isMarketplaceListing} from "../src/lib/marketing/portfolio";
import {calculations,commission,taggedLink,referralLink,validWindow,safePublicUrl} from "../src/lib/marketing/math";
import {payload,starter,immutable,validateKey} from "../src/lib/marketing/model";
describe("studio portfolio",()=>{
 it("keeps all 21 public lanes with five measured stages, excluding internal / retired brands",()=>{
 expect(profiles).toHaveLength(21);expect(new Set(profiles.map(p=>p.id)).size).toBe(21);
 expect(profiles.every(p=>funnels[p.vertical].length===5&&payload.safeParse(starter(p.id)).success)).toBe(true);
 expect(isRetired({name:"Copy Cat Trader"})).toBe(true);expect(starter("cashclaw")).toBeNull();expect(starter("pocket")?.landing).toBe("");expect(starter("sunberry")?.landing).toBe("");
 });
 it("keeps marketplace tracking on-platform and scoped to Bright Digital",()=>{
  const p={...starter("digital")!,channel:"Upwork" as const,landing:"",budgetCents:0};
  expect(payload.safeParse(p).success).toBe(true);
  expect(payload.safeParse({...p,scope:"clinic"}).success).toBe(false);
  expect(payload.safeParse({...p,landing:"https://example.org/"}).success).toBe(false);
  expect(isMarketplaceListing("Upwork","https://www.upwork.com/services/product/marketing-sample-audit-12345")).toBe(true);
  expect(isMarketplaceListing("Fiverr","https://www.fiverr.com/sample_seller/sample-audit")).toBe(true);
  expect(isMarketplaceListing("Fiverr","https://www.fiverr.com/users/settings")).toBe(false);
  expect(isMarketplaceListing("Fiverr","https://example.org/sample_seller/sample-audit")).toBe(false);
  expect(isMarketplaceListing("Upwork","https://www.upwork.com/services/product/marketing-sample-audit-12345?contact=1")).toBe(false);
  expect(campaignFunnel("b2b","Upwork")[4]).toBe("Paid completed orders");
  expect(campaignFunnel("b2b","Google Search")).toEqual(funnels.b2b);
 });
 it("rejects approvals without gates or known budget",()=>{const p=starter("clinic")!;expect(payload.safeParse({...p,stage:"approved"}).success).toBe(false);const q={...p,stage:"approved" as const,budgetCents:0,gates:{destination:true,tracking:true,policy:true,creative:true,launch:true}};expect(payload.safeParse(q).success).toBe(true);expect(immutable(q,{...q,copy:"changed"})).toBe(false);expect(validateKey("campaign:petwell:test",p)).toBe(false)});
 it("preserves unknown and cohort boundaries",()=>{const m={counts:[100,50,10,5,2] as [number,number,number,number,number],matched:true,grossCents:10000,refundCents:1000,spendCents:2000,variableCents:1000,customers:2};expect(calculations(m)).toEqual({rates:[50,20,50,40],netCents:9000,cacCents:1000,roas:4.5,contributionCents:6000});expect(calculations({...m,matched:false,refundCents:null}).roas).toBeNull();expect(commission(null,2500,0).earned).toBeNull();expect(commission(10000,2500,500)).toEqual({earned:2500,outstanding:2000})});
 it("rejects clinical or identifiable links and invalid dates",()=>{expect(safePublicUrl("https://example.org/appointments/123")).toBe(false);expect(safePublicUrl("https://example.org/?email=a")).toBe(false);expect(taggedLink("https://example.org/","petwell","test","instagram","reel")).toContain("utm_campaign=bo-petwell-test");expect(referralLink("https://example.org","abc-123")).toContain("ref=abc-123");expect(validWindow("2026-12","2026-12-16","2026-12-16")).toBe(false);expect(validWindow("2026-11","2026-11-31","2026-12-16")).toBe(false);});
});
