import {expect,it} from "vitest";
import {experiment,fresh,leadPriority,evaluateWindow} from "../src/lib/growth";
it("does not promote a tiny pilot or invalid counts",()=>{
 expect(experiment(10,0,10,1)).toBe("Collect more evidence");
 expect(experiment(100,3,100,101)).toBe("Invalid counts");
 expect(experiment(100,20,100,20)).toBe("Inconclusive");
 expect(experiment(100,0,100,40)).toBe("Review B");
});
it("suppression and missing permission take precedence",()=>{
 expect(leadPriority(true,true,true,true)).toBe("Hold");
 expect(leadPriority(true,true,false,false)).toBe("Hold");
});
it("rejects missing or future health readings",()=>{
 expect(fresh(undefined,1000,5)).toBe(false);
 expect(fresh("2026-12-01",1000,5)).toBe(false);
});
it("does not infer CAC or contribution without attribution",()=>{
 const m={kind:"measurement" as const,scope:"clinic",target:"campaign:clinic:test",month:"2026-12",through:"2026-12-16",source:"test",counts:[100,50,5,4,3] as [number,number,number,number,number],matched:false,grossCents:10000,refundCents:0,spendCents:300,variableCents:500,customers:3};
 expect(evaluateWindow(m)).toMatchObject({cac:null,low:-1,contribution:null});
 expect(evaluateWindow({...m,matched:true})).toMatchObject({cac:100,low:1,contribution:9200});
});