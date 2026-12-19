import {getHumanActor} from "@/lib/auth";
import {parseTotals} from "@/lib/quantum-mind";

export const dynamic = "force-dynamic";
const result=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});

export async function GET(){
 if(!await getHumanActor())return result({error:"Sign-in required"},401);
 const host=process.env.QM_REPORT_ORIGIN??"", token=process.env.QM_REPORT_TOKEN??"";
 if(!/^https:\/\/[a-z0-9.-]+$/i.test(host)||token.length<40)return result({error:"Awaiting reporting connection"},503);
 try{
   const response=await fetch(host+"/api/sessions/reporting-snapshot/",{headers:{Authorization:"Bearer "+token},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000)});
   if(!response.ok)throw Error();
   return result(parseTotals(await response.json()));
 }catch{return result({error:"Report unavailable"},502)}
}
