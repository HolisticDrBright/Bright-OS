import type {Campaign,Entry,Measurement} from "./model";
export function approvedLanding(rows:Entry[],scope:string){
 const urls=new Set(rows.flatMap(({payload:p})=>p.kind==="campaign"&&p.scope===scope&&p.stage==="approved"&&p.gates.destination&&p.gates.tracking&&p.landing?[p.landing]:[]));
 return urls.size===1?Array.from(urls)[0]:"";
}
export function nextStep(p:Campaign,r:Measurement|null){
 if(p.stage==="paused"||p.stage==="archived")return "On hold";
 if(!p.landing)return "Add destination";
 if(!p.gates.destination)return "Verify destination";
 if(!p.gates.tracking)return "Test conversion event";
 if(p.stage!=="approved")return "Review plan";
 if(!r)return "Record results";
 if(r.counts[4]===null)return "Verify final conversion";
 return r.matched?"Review economics":"Reconcile cohort";
}
