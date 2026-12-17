import { calculations } from "./marketing/math";
import type { Measurement } from "./marketing/model";
export function evaluateWindow(m:Measurement){
 const economics=calculations(m);
 const rates=economics.rates;
 const low=rates.reduce<number>((a,r,i)=>r!==null && (a<0||r<rates[a]!) ? i:a,-1);
 return {net:economics.netCents,cac:economics.cacCents,contribution:m.matched?economics.contributionCents:null,
  low,rate:low<0?null:rates[low]};
}
export function experiment(a:number,x:number,b:number,y:number){
 if (![a,x,b,y].every(n=>Number.isSafeInteger(n)&&n>=0)||x>a||y>b) return "Invalid counts";
 if(Math.min(a,b)<50||x+y<10)return "Collect more evidence";
 // Conservative Wilson interval screen for a single, pre-planned comparison.
 function interval(n:number,k:number){
  const p=k/n,z=1.96,d=1+z*z/n,c=(p+z*z/(2*n))/d,w=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/d;
  return [c-w,c+w];
 }
 const A=interval(a,x),B=interval(b,y);
 return A[0]>B[1]?"Review A":B[0]>A[1]?"Review B":"Inconclusive";
}
export function leadPriority(fit:boolean,intent:boolean,consent:boolean,suppressed:boolean){
 return suppressed||!consent?"Hold":fit&&intent?"Priority review":intent?"Route inquiry":fit?"Review fit":"Research";
}
export function fresh(iso:string|undefined,now:number,minutes:number){
 const age=now-Date.parse(iso||"");
 return age>=0&&age<=minutes*60000;
}