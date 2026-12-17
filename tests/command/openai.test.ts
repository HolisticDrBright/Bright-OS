import {it,expect,vi,afterEach} from "vitest";
import Commands from "@/lib/claude/openai";
import {computeCostUsd} from "@/lib/claude/pricing";
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals()});
const p={model:"gpt-4.1-mini",system:"test",messages:[{role:"user" as const,content:"hello"}],max_tokens:8};
const result={status:"completed",output:[{type:"message",content:[{text:"hello"}]}],usage:{input_tokens:100,output_tokens:10,input_tokens_details:{cached_tokens:50}}};
it("preserves tool IDs and charges cached input once",async()=>{
 vi.stubEnv("OPENAI_API_KEY","mock");
 const send=vi.fn().mockResolvedValue(Response.json({...result,output:[{type:"function_call",name:"check",arguments:"{}",call_id:"call_1"}]}));
 vi.stubGlobal("fetch",send);
 const r=await new Commands().messages.create(p);
 expect(r.content[0]).toMatchObject({type:"tool_use",id:"call_1",input:{}});
 expect(computeCostUsd(p.model,r.usage)).toBe(0.000041);
 expect(JSON.parse(send.mock.calls[0][1].body)).toMatchObject({store:false,max_output_tokens:32});
});
it("streams text and requires a completed response",async()=>{
 vi.stubEnv("OPENAI_API_KEY","mock");
 const events=[{type:"response.output_text.delta",delta:"hello"},{type:"response.completed",response:result}];
 vi.stubGlobal("fetch",async()=>new Response(events.map(x=>"data: "+JSON.stringify(x)+"\r\n\r\n").join("")));
 const stream=new Commands().messages.stream(p);
 let text="";for await(const e of stream)text+=e.delta.text;
 expect(text).toBe("hello");expect((await stream.finalMessage()).stop_reason).toBe("end_turn");
});
