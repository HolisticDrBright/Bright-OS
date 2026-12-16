import type Anthropic from "@anthropic-ai/sdk";
import { env } from "@/lib/env";

// Compatibility boundary for the command loop. No provider SDK is loaded.
type RequestBody = {
 model:string; max_tokens:number; system:string | {text:string}[];
 messages:Anthropic.MessageParam[]; tools?:Anthropic.Tool[];
};
type Block = {type:"text";text:string}|{type:"tool_use";id:string;name:string;input:unknown};
type Output = {type:string;content?:{type:string;text?:string;refusal?:string}[];call_id?:string;name?:string;arguments?:string};
type Result = {status:string;output:Output[];usage:{input_tokens:number;output_tokens:number;input_tokens_details?:{cached_tokens?:number}}};

function normalize(r:Result){
 if(r.status!=="completed"||!r.usage)throw Error("OpenAI response incomplete");
 const content:Block[]=[];
 for(const item of r.output){
  if(item.type==="function_call"){
   if(!item.name||!item.call_id||!item.arguments)throw Error("Missing tool arguments");
   const input=JSON.parse(item.arguments);
   if(!input||typeof input!=="object"||Array.isArray(input))throw Error("Invalid tool input");
   content.push({type:"tool_use",id:item.call_id,name:item.name,input});
  }
  if(item.type==="message")for(const part of item.content??[]){
   if(part.text||part.refusal)content.push({type:"text",text:part.text||part.refusal!});
  }
 }
 if(!content.length)throw Error("Empty OpenAI response");
 const cached=r.usage.input_tokens_details?.cached_tokens??0;
 return {content,stop_reason:content.some(b=>b.type==="tool_use")?"tool_use":"end_turn",
  usage:{input_tokens:r.usage.input_tokens-cached,cache_read_input_tokens:cached,output_tokens:r.usage.output_tokens}};
}
async function request(p:RequestBody,stream:boolean){
 if(!env.openaiApiKey)throw Error("Configure OPENAI_API_KEY on the Bright OS server");
 const input:unknown[]=[];
 for(const m of p.messages){
  if(typeof m.content==="string"){input.push(m);continue}
  for(const b of m.content){
   if(b.type==="text")input.push({role:m.role,content:b.text});
   else if(b.type==="tool_use")input.push({type:"function_call",call_id:b.id,name:b.name,arguments:JSON.stringify(b.input)});
   else if(b.type==="tool_result")input.push({type:"function_call_output",call_id:b.tool_use_id,output:typeof b.content==="string"?b.content:JSON.stringify(b.content??[])});
   else throw Error("Unsupported command content");
  }
 }
 const res=await fetch("https://api.openai.com/v1/responses",{
  method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(90000),
  headers:{Authorization:"Bearer "+env.openaiApiKey,"Content-Type":"application/json"},
  body:JSON.stringify({model:p.model,store:false,stream,input,max_output_tokens:Math.max(32,p.max_tokens),
   instructions:typeof p.system==="string"?p.system:p.system.map(x=>x.text).join("\n\n"),
   tools:p.tools?.map(t=>({type:"function",name:t.name,description:t.description,parameters:t.input_schema,strict:false}))})
 });
 if(!res.ok)throw Error("OpenAI request failed ("+res.status+")");
 return res;
}
export default class OpenAICommands {
 messages={
  create:async(p:RequestBody)=>normalize(await (await request(p,false)).json()),
  stream(p:RequestBody){
   let final:ReturnType<typeof normalize>|undefined;
   return {
    async *[Symbol.asyncIterator](){
     const body=(await request(p,true)).body;
     if(!body)throw Error("Missing OpenAI stream");
     const reader=body.pipeThrough(new TextDecoderStream()).getReader();
     let pending="";
     try{
      while(true){
       const {done,value}=await reader.read();
       pending+=value??"";
       const lines=pending.split("\n");pending=done?"":lines.pop()!;
       for(const line of lines){
        if(!line.startsWith("data:"))continue;
        const data=line.slice(5).trim();
        if(!data||data==="[DONE]")continue;
        const event=JSON.parse(data);
        if(event.type==="response.output_text.delta"||event.type==="response.refusal.delta")
         yield {type:"content_block_delta",delta:{type:"text_delta",text:event.delta}};
        if(event.type==="response.completed"){final=normalize(event.response);return}
        if(["error","response.failed","response.incomplete"].includes(event.type))throw Error("OpenAI stream failed");
       }
       if(done)throw Error("OpenAI stream interrupted");
      }
     }finally{await reader.cancel().catch(()=>{});}
    },
    async finalMessage(){if(!final)throw Error("Missing final response");return final}
   };
  }
 };
}
