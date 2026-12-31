import {z} from "zod";
import { getProfile, media, isMarketplaceChannel, isMarketplaceListing } from "./portfolio";
import { safePublicUrl, validWindow, pacificToday } from "./math";
const scope=z.string().refine(s=>Boolean(getProfile(s)),"Choose an approved active campaign lane");
const clean=(n:number)=>z.string().trim().max(n).refine(s=>!/(?:\S+@\S+\.\S+|\b\d{3}[-. )]+\d{3}[-. ]\d{4}\b|https?:\/\/\S+\?)/i.test(s),"Remove contact information and identifiable URL parameters");
const required=(n:number)=>clean(n).refine(s=>!!s);
const money=z.number().int().min(0).max(1e11).nullable();
const count=z.number().int().min(0).max(1e9).nullable();
const code=z.string().regex(/^[a-z0-9_-]{3,45}$/);
const url=z.string().max(300).refine(s=>!s||safePublicUrl(s),"Public HTTPS page only; no booking, account, checkout or query parameters.");
const key=z.string().regex(/^[a-z0-9:_-]{1,160}$/);
export const states=["draft","review","approved","paused","archived"] as const;
export const creatorStates=["candidate","approved_to_contact","outreach_reported","interested","agreement_review","active_reported","closed"] as const;
const gates=z.object({destination:z.boolean(),tracking:z.boolean(),policy:z.boolean(),creative:z.boolean(),launch:z.boolean()}).strict();
export const campaign=z.object({kind:z.literal("campaign"),scope,title:required(120),channel:z.enum(media),offer:clean(400),copy:required(1200),cta:required(130),asset:clean(400),landing:url,stage:z.enum(states),budgetCents:money,due:z.iso.date().nullable(),gates}).strict();
export const creator=z.object({kind:z.literal("creator"),scope,name:required(120),source:url,code,stage:z.enum(creatorStates),rateBps:z.number().int().min(0).max(10000).nullable(),termMonths:z.number().int().min(1).max(120).nullable(),basis:z.enum(["unconfirmed","first_year_net_subscription","eligible_net_collections","approved_flat_terms"]),termsApproved:z.boolean(),notes:clean(500)}).strict();
export const measurement=z.object({kind:z.literal("measurement"),scope,target:key,month:z.string(),through:z.iso.date(),counts:z.tuple([count,count,count,count,count]),matched:z.boolean(),grossCents:money,refundCents:money,spendCents:money,variableCents:money,customers:count,source:required(300)}).strict();
export const referral=z.object({kind:z.literal("referral"),scope,target:key,month:z.string(),through:z.iso.date(),clicks:count,customers:count,eligibleCents:money,rateBps:z.number().int().min(0).max(10000),paidCents:money,source:required(300)}).strict();
export const payload=z.discriminatedUnion("kind",[campaign,creator,measurement,referral]).superRefine((p,ctx)=>{
 const fail=(message:string)=>ctx.addIssue({code:"custom",message});
 if(p.kind==="campaign"){
  if(isMarketplaceChannel(p.channel)&&(p.scope!=="digital"||(p.landing&&!isMarketplaceListing(p.channel,p.landing))))fail("Marketplace campaigns belong to Bright Digital only; use an untagged public platform listing or leave draft destination blank.");
  if(p.stage==="approved"&&(!p.landing||!Object.values(p.gates).every(Boolean)||p.budgetCents===null))fail("Approve destination, tracking, policy, creative, launch readiness and an explicit budget (0 for no paid spend).");
 }
 if(p.kind==="creator"){
  if(p.termsApproved&&(p.rateBps===null||p.basis==="unconfirmed"||p.basis==="approved_flat_terms"||p.termMonths===null))fail("Percentage terms need verified basis, rate and duration.");
  if(p.stage==="active_reported"&&!p.termsApproved)fail("Confirm the agreement first.");
 }
 if(p.kind==="measurement"||p.kind==="referral"){
  if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(p.month)||!p.through.startsWith(p.month+"-"))fail("Use a single Pacific month.");
 }
 if(p.kind==="measurement"&&p.matched){
  for(let i=1;i<p.counts.length;i++){if(p.counts[i]!==null&&p.counts[i-1]!==null&&p.counts[i]!>p.counts[i-1]!)fail("Matched unique cohort counts cannot increase along stages.");}
 }
});
export const record=z.object({record_key:key,revision:z.number().int().positive(),recorded_at:z.iso.datetime({offset:true}),payload});
export const submission=z.object({record_key:key,revision:z.number().int().min(0).max(2147483646),payload}).strict();
export type Campaign=z.infer<typeof campaign>;
export type Creator=z.infer<typeof creator>;
export type Measurement=z.infer<typeof measurement>;
export type Referral=z.infer<typeof referral>;
export type Payload=z.infer<typeof payload>;
export type Entry=z.infer<typeof record>;
export function starter(id:string):Campaign|null {
 const p=getProfile(id);if(!p)return null;
 return {kind:"campaign",scope:p.id,title:p.name+" · first campaign",channel:p.channels[0],offer:p.offer,copy:p.pitch,cta:p.cta,asset:"",landing:p.landing,stage:"draft",budgetCents:null,due:null,gates:{destination:false,tracking:false,policy:false,creative:false,launch:false}};
}
export function validateKey(k:string,p:Payload) {
 if(p.kind==="campaign"||p.kind==="creator")return new RegExp("^"+p.kind+":"+p.scope+":[a-z0-9_-]{1,45}$").test(k);
 return k===p.kind+":"+p.target+":"+p.month&&p.target.startsWith((p.kind==="measurement"?"campaign":"creator")+":"+p.scope+":")&&validWindow(p.month,p.through,pacificToday());
}
export function immutable(prev:Payload,next:Payload):boolean {
 if(prev.kind!==next.kind||prev.scope!==next.scope)return false;
 if(prev.kind==="campaign"&&next.kind==="campaign"){
  if(prev.stage==="approved"&&next.stage!=="draft"){
   const {stage:a,...p}=prev,{stage:b,...q}=next;return JSON.stringify(p)===JSON.stringify(q);
  }
 }
 if(prev.kind==="creator"&&next.kind==="creator"){
  if(prev.code!==next.code)return false;
  if(prev.termsApproved&&(!next.termsApproved||prev.rateBps!==next.rateBps||prev.termMonths!==next.termMonths||prev.basis!==next.basis))return false;
 }
 if(prev.kind==="measurement"&&next.kind==="measurement"||prev.kind==="referral"&&next.kind==="referral"){
  if(prev.target!==next.target||prev.month!==next.month||prev.through>next.through)return false;
  if(prev.kind==="referral"&&next.kind==="referral"&&prev.rateBps!==next.rateBps)return false;
 }
 return true;
}
