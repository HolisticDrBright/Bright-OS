import {it,expect} from "vitest";
import {health,type Job} from "../src/components/hud/health";
const now=Date.parse("2026-12-10T17:00:00Z");
const job={due_at:"2026-12-10T15:00:00Z"} as Job;
it("distinguishes absent results from failures",()=>{
 expect(health(job,now)).toBe("Receipt overdue");
 expect(health({...job,outcome:"failed"},now)).toBe("Failed");
 expect(health({...job,paused:true},now)).toBe("Paused");
 expect(health(job,now-5400000)).toBe("Awaiting receipt");
 expect(health({...job,ran_at:job.due_at,success_at:job.due_at},now)).toBe("Successful");
});