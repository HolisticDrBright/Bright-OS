export type Job={slug:string;title:string;owner:string;cadence:string;zone:string;starts:string;at_time:string;paused:boolean;policy:string;checked_at:string;next_at:string|null;due_at:string|null;success_at:string|null;ran_at:string|null;outcome:string|null;latest_report:string|null;report_at:string|null};
export function health(j:Job,now:number){
 if(j.slug?.startsWith("inbox-"))return "Read-only · check Cowork";
 if(j.outcome==="partial")return "Partial";
 if(j.paused)return "Paused";
 if(j.outcome==="failed")return "Failed";
 if(j.due_at && now-Date.parse(j.due_at)>3600000 && (!j.ran_at||Date.parse(j.ran_at)<Date.parse(j.due_at)-1800000)) return "Receipt overdue";
 if(j.outcome==="in_progress")return "Running";
 if(j.success_at)return "Successful";
 return j.due_at?"Awaiting receipt":"Scheduled";
}