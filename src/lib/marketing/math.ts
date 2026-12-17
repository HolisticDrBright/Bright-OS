export type Funnel = [number|null,number|null,number|null,number|null,number|null];
export function percent(n:number|null,d:number|null):number|null {
  return n===null||d===null||d<=0?null:100*n/d;
}
export function calculations(reading:{counts:Funnel;matched:boolean;grossCents:number|null;refundCents:number|null;spendCents:number|null;variableCents:number|null;customers:number|null}) {
  const {counts,matched,grossCents,refundCents,spendCents,variableCents,customers}=reading;
  const netCents=grossCents===null||refundCents===null?null:grossCents-refundCents;
  return {
    rates:counts.slice(1).map((n,i)=>matched?percent(n,counts[i]):null),
    netCents,
    cacCents:matched&&spendCents!==null&&customers!==null&&customers>0?spendCents/customers:null,
    roas:matched&&netCents!==null&&spendCents!==null&&spendCents>0?netCents/spendCents:null,
    contributionCents:netCents!==null&&spendCents!==null&&variableCents!==null?netCents-spendCents-variableCents:null
  };
}
export function commission(eligibleCents:number|null,rateBps:number|null,paidCents:number|null) {
  const earned=eligibleCents===null||rateBps===null?null:Math.round(eligibleCents*rateBps/10000);
  return {earned, outstanding:earned===null||paidCents===null?null:earned-paidCents};
}
export function validDay(s:string) {
  if(!/^20\d{2}-\d{2}-\d{2}$/.test(s))return false;
  const d=new Date(s+"T00:00:00Z");
  return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s;
}
export function pacificToday(now=new Date()) {
  return new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
}
// Explicit aggregate windows; no overlap or daily sums for distinct-user metrics.
export function validWindow(month:string,through:string,today:string) {
  return /^20\d{2}-(0[1-9]|1[0-2])$/.test(month)&&validDay(through)&&through.startsWith(month+"-")&&through<today;
}
export function safePublicUrl(raw:string) {
  try {
    const u=new URL(raw);
    return u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&
      /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(u.hostname)&&!/^(?:\d+\.)+\d+$/.test(u.hostname)&&
      !/\.(?:internal|local|test|localhost)$/i.test(u.hostname)&&!/(?:^|\/)(?:bookings?|appointments?|patient|portal|confirmation|checkout|account|intake)(?:\/|$)/i.test(u.pathname);
  } catch {return false;}
}
export function taggedLink(raw:string,scope:string,key:string,source:string,format:string) {
  if(!safePublicUrl(raw)||![scope,key,source,format].every(s=>/^[a-z0-9_-]{1,70}$/.test(s)))return null;
  const u=new URL(raw);u.searchParams.set("utm_source",source);u.searchParams.set("utm_medium","campaign");
  u.searchParams.set("utm_campaign","bo-"+scope+"-"+key);u.searchParams.set("utm_id","bo-"+scope+"-"+key);u.searchParams.set("utm_content",format);
  return u.toString();
}
export function referralLink(raw:string,code:string) {
  if(!safePublicUrl(raw)||!/^[a-z0-9_-]{3,45}$/.test(code))return null;
  const u=new URL(raw);u.searchParams.set("utm_source","creator");u.searchParams.set("utm_medium","affiliate");u.searchParams.set("utm_campaign","bo-"+code);
  u.searchParams.set("ref",code);return u.toString();
}
