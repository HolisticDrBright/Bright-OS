import {describe,expect,it} from "vitest";
import {reconcileConversions,type ConversionReceipt,type ConversionWindow} from "../src/lib/marketing/conversion-evidence";
const window:ConversionWindow={scope:"example",campaign:"launch",month:"2026-12",through:"2026-12-29",complete:["registration","purchase","refund","fee"],receipts:[]};
const receipt:ConversionReceipt={scope:"example",campaign:"launch",kind:"purchase",source:"store",receipt:"reference_01",day:"2026-12-29",test:false,verified:true,cents:1000};
describe("sanitized conversion evidence",()=>{
 it("deduplicates each receipt, excludes test/unverified and retains unknown cohorts",()=>{
 const r=reconcileConversions({...window,receipts:[receipt,receipt,{...receipt,receipt:"reference_02",test:true},{...receipt,receipt:"reference_03",verified:false},{...receipt,kind:"refund",receipt:"reference_04",cents:200},{...receipt,kind:"fee",receipt:"reference_05",cents:100}]});
 expect(r).toMatchObject({purchaseReceipts:1,registrationReceipts:0,bookingReceipts:null,grossCents:1000,refundCents:200,feeCents:100,netAfterFeesCents:700,customers:null,matched:false});
 });
 it("does not infer zero or net without complete independent coverage",()=>{expect(reconcileConversions({...window,complete:["purchase"],receipts:[receipt]})).toMatchObject({grossCents:1000,refundCents:null,feeCents:null,netAfterFeesCents:null});});
 it("rejects cross-campaign evidence, invalid dates, conflicting duplicates and private-looking IDs",()=>{
 for(const bad of [{...receipt,scope:"other"},{...receipt,day:"2026-12-30"},{...receipt,day:"2026-12-99"},{...receipt,receipt:"someone@example.com"},{...receipt,cents:-1}])expect(()=>reconcileConversions({...window,receipts:[bad]})).toThrow();
 expect(()=>reconcileConversions({...window,receipts:[receipt,{...receipt,cents:999}]})).toThrow();
 });
});
