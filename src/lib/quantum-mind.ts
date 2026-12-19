export function parseTotals(payload:unknown){
 if(typeof payload!=="object"||!payload)throw Error();
 const obj=payload as Record<string,unknown>;
 const out=obj.outcomes as Record<string,unknown>;
 if(obj.window_days!==30||!out||typeof out!=="object")throw Error();
 function count(n:unknown){
   if(n===null)return null;
   if(typeof n!=="number"||!Number.isSafeInteger(n)||n<10)throw Error();
   return n;
 }
 return {Completed:count(obj.completed),Failed:count(obj.failed),"Action tried":count(out.done),
   "Partly tried":count(out.partial),"Not yet":count(out.missed),"Discomfort":count(out.uncomfortable)};
}
