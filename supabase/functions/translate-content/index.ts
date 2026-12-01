import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:any,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"POST required"},405);
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),key=Deno.env.get("OPENAI_API_KEY");
 if(!url||!anon)return json({error:"Backend configuration missing"},500);
 const client=createClient(url,anon,{global:{headers:{Authorization:req.headers.get("Authorization")||""}}});
 const {data:{user},error:authErr}=await client.auth.getUser();if(authErr||!user)return json({error:"Sign in required"},401);
 let body:any;try{body=await req.json()}catch{return json({error:"Invalid JSON"},400)}
 const businessId=String(body.business_id||"").trim(),content=String(body.content||"").trim(),language=String(body.language||"").trim();
 if(!businessId||!content||!language)return json({error:"business_id, content and language required"},400);
 if(content.length>10000)return json({error:"Text is too long to translate (10,000 characters max)."},413);
 const {data:b,error}=await client.from("businesses").select("id,owner_user_id").eq("id",businessId).single();
 if(error||b.owner_user_id!==user.id)return json({error:"Business access denied"},403);
 if(!key)return json({status:"provider_unavailable",error:"Translation AI is not configured. Add/verify the server-side OpenAI API key to enable accurate translations."},503);
 const model=Deno.env.get("OPENAI_MODEL")||"gpt-6-luna";
 const instructions="Translate the provided customer-facing marketing text faithfully into the requested language. Preserve meaning, structure, numbers, contact information, business names, URLs, hashtags when appropriate, and CTA intent. Do not add new offers, claims, prices or facts. Use natural, professional language appropriate for local business marketing. Return translated text only.";
 const response=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+key},body:JSON.stringify({model,instructions,input:"Target language: "+language+"\nText to translate:\n"+content,max_output_tokens:1800})});
 if(!response.ok)return json({status:"provider_error",error:"Translation provider failed. Verify model access, API quota and key."},502);
 const data=await response.json();const output=(Array.isArray(data.output)?data.output:[]).flatMap((o:any)=>Array.isArray(o.content)?o.content:[]).filter((c:any)=>c.type==="output_text").map((c:any)=>c.text||"").join("\n").trim();
 if(!output)return json({status:"empty_response",error:"Translation provider returned empty text."},502);
 return json({status:"translated",language,content:output,model});
});
