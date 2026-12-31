import type {Campaign,Entry,Measurement} from "./model";
import {isMarketplaceChannel,isMarketplaceListing} from "./portfolio";

// An approved stage alone is not enough: imported or legacy rows may have
// incomplete verification. Fail closed rather than returning a launch link.
export function campaignBlockers(p:Campaign):string[]{
 const blockers:string[]=[];
 if(p.stage==="paused"||p.stage==="archived")return ["On hold"];
 if(!p.landing)blockers.push("Add destination");
 else if(p.gates?.destination!==true||(isMarketplaceChannel(p.channel)&&!isMarketplaceListing(p.channel,p.landing)))blockers.push("Verify destination");
 if(isMarketplaceChannel(p.channel)&&p.scope!=="digital")blockers.push("Verify Bright Digital scope");
 if(p.gates?.tracking!==true)blockers.push(isMarketplaceChannel(p.channel)?"Verify platform order reporting":"Test conversion event");
 if(p.gates?.policy!==true)blockers.push("Verify policy");
 if(p.gates?.creative!==true)blockers.push("Verify creative");
 if(p.gates?.launch!==true)blockers.push("Verify launch readiness");
 if(!Number.isSafeInteger(p.budgetCents)||p.budgetCents===null||p.budgetCents<0)blockers.push("Confirm budget");
 if(p.stage!=="approved")blockers.push("Review plan");
 return blockers;
}

export function approvedLanding(rows:Entry[],scope:string){
 const urls=new Set(rows.flatMap(({payload:p})=>p.kind==="campaign"&&p.scope===scope&&!isMarketplaceChannel(p.channel)&&campaignBlockers(p).length===0?[p.landing]:[]));
 return urls.size===1?Array.from(urls)[0]:"";
}

export function nextStep(p:Campaign,r:Measurement|null){
 const blockers=campaignBlockers(p);
 if(blockers.length)return blockers[0];
 if(!r)return "Record results";
 if(r.counts[4]===null)return "Verify final conversion";
 return r.matched?"Review economics":"Reconcile cohort";
}

// Counts are inventory, not proof of conversion or permission to send.
// Include requested scopes even if no campaigns have been created.
export function portfolioReadiness(rows:Entry[],scopes:readonly string[]){
 return Array.from(new Set(scopes)).map(scope=>{
  const campaigns=rows.filter(({payload:p})=>p.kind==="campaign"&&p.scope===scope);
  const approved=campaigns.filter(({payload:p})=>p.kind==="campaign"&&campaignBlockers(p).length===0).length;
  return {scope,campaigns:campaigns.length,approved,unready:campaigns.length-approved};
 });
}
