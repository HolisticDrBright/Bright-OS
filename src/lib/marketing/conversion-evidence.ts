// Pure, read-only reconciliation for sanitized provider receipts. No network, database,
// identities or sending. Only complete, independently verified source windows can yield
// a zero. A receipt count is not a unique customer count or a matched funnel.
export type ConversionKind="registration"|"booking_completed"|"purchase"|"refund"|"fee";
export type ConversionReceipt={scope:string;campaign:string;kind:ConversionKind;source:string;receipt:string;day:string;test:boolean;verified:boolean;cents?:number};
export type ConversionWindow={scope:string;campaign:string;month:string;through:string;complete:readonly ConversionKind[];receipts:readonly ConversionReceipt[]};
const code=/^[a-z0-9_-]{1,64}$/;
const receiptId=/^[A-Za-z0-9_-]{8,128}$/;
const kinds:ConversionKind[]=["registration","booking_completed","purchase","refund","fee"];
const moneyKinds:ConversionKind[]=["purchase","refund","fee"];
const date=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
export function reconcileConversions(input:ConversionWindow){
 if(!code.test(input.scope)||!code.test(input.campaign)||!date(input.through)||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(input.month)||!input.through.startsWith(input.month+"-"))throw Error("Invalid scope or reporting window");
 const done=new Set(input.complete);if(input.complete.some(k=>!kinds.includes(k)))throw Error("Unknown coverage type");
 const seen=new Map<string,string>();
 const counts:Record<ConversionKind,number>={registration:0,booking_completed:0,purchase:0,refund:0,fee:0};
 const money:Record<"purchase"|"refund"|"fee",number>={purchase:0,refund:0,fee:0};
 for(const r of input.receipts){
  if(r.scope!==input.scope||r.campaign!==input.campaign||!date(r.day)||!r.day.startsWith(input.month+"-")||r.day>input.through)throw Error("Receipt outside selected scope or complete window");
  if(!kinds.includes(r.kind)||!code.test(r.source)||!receiptId.test(r.receipt)||typeof r.test!=="boolean"||typeof r.verified!=="boolean")throw Error("Invalid sanitized receipt");
  const isMoney=moneyKinds.includes(r.kind);
  if(isMoney&&(!Number.isSafeInteger(r.cents)||r.cents!<0)||!isMoney&&r.cents!==undefined)throw Error("Invalid cents");
  const key=[r.source,r.kind,r.receipt].join(":");
  const signature=JSON.stringify([r.day,r.test,r.verified,r.cents]);
  const prior=seen.get(key);
  if(prior!==undefined){if(prior!==signature)throw Error("Conflicting duplicate receipt");continue}
  seen.set(key,signature);
  if(r.test||!r.verified)continue;
  counts[r.kind]++;
  if(isMoney){const k=r.kind as keyof typeof money;money[k]+=r.cents!;if(!Number.isSafeInteger(money[k]))throw Error("Revenue exceeds safe integer");}
 }
 const n=(k:ConversionKind)=>done.has(k)?counts[k]:null;
 const m=(k:keyof typeof money)=>done.has(k)?money[k]:null;
 const grossCents=m("purchase"),refundCents=m("refund"),feeCents=m("fee");
 return {registrationReceipts:n("registration"),bookingReceipts:n("booking_completed"),purchaseReceipts:n("purchase"),grossCents,refundCents,feeCents,netAfterFeesCents:grossCents!==null&&refundCents!==null&&feeCents!==null?grossCents-refundCents-feeCents:null,customers:null,matched:false as const};
}
