import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigins=new Set(["https://urbanbuying.com","https://www.urbanbuying.com"]);
const headers=(origin:string|null)=>({
 ...(origin&&allowedOrigins.has(origin)?{"Access-Control-Allow-Origin":origin}:{}),
 "Vary":"Origin","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type",
 "Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store",
});
const respond=(req:Request,status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:headers(req.headers.get("Origin"))});
const clean=(v:unknown,n:number)=>String(v??"").trim().slice(0,n);
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:headers(req.headers.get("Origin"))});
 if(req.method!=="POST")return respond(req,405,{success:false,error:"POST required"});
 try{
  const authorization=req.headers.get("Authorization")||"";
  const token=authorization.replace(/^Bearer\s+/i,"");
  if(!token)return respond(req,401,{success:false,error:"Authentication required."});
  const url=Deno.env.get("SUPABASE_URL"),serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const allowlist=(Deno.env.get("URBANLEADS_PRIVACY_OPERATOR_IDS")||"").split(",").map(x=>x.trim()).filter(Boolean);
  const workerSecret=Deno.env.get("BUYER_PRIVACY_WORKER_SECRET");
  if(!url||!serviceKey||!workerSecret||workerSecret.length<32||allowlist.length===0)
   return respond(req,503,{success:false,error:"Privacy approval is not configured."});
  const db=createClient(url,serviceKey,{auth:{persistSession:false}});
  const {data:userData,error:userError}=await db.auth.getUser(token);
  const operator=userData?.user;
  if(userError||!operator||!allowlist.includes(operator.id))
   return respond(req,403,{success:false,error:"Trusted privacy operator authorization required."});
  const body=await req.json();
  if(!body||typeof body!=="object"||Array.isArray(body))return respond(req,400,{success:false,error:"Invalid approval request."});
  const challengeId=clean((body as Record<string,unknown>).challenge_id,64);
  const reason=clean((body as Record<string,unknown>).reason,500);
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(challengeId)||reason.length<5)
   return respond(req,400,{success:false,error:"A verified withdrawal reference and reason are required."});
  const approval=await db.rpc("approve_urbanleads_buyer_withdrawal",{
   p_challenge_id:challengeId,p_operator_id:operator.id,p_reason:reason,
  });
  if(approval.error||approval.data?.success!==true||!approval.data?.approval_id)
   return respond(req,409,{success:false,error:"This verified withdrawal is not available for approval."});
  const workerUrl=url.replace(/\/$/,"")+"/functions/v1/buyer-privacy-revocation-worker";
  let workerResponse:Response;
  try{
   workerResponse=await fetch(workerUrl,{
    method:"POST",
    headers:{
     "Authorization":"Bearer "+serviceKey,
     "apikey":serviceKey,
     "Content-Type":"application/json",
     "x-urbanleads-worker-secret":workerSecret,
    },
    body:JSON.stringify({approval_id:approval.data.approval_id}),
   });
  }catch{
   return respond(req,202,{success:true,approval_pending:true,message:"Approval is recorded. An authorized operator can safely retry this action if processing does not complete."});
  }
  const workerResult=await workerResponse.json().catch(()=>({}));
  if(!workerResponse.ok||workerResult?.success!==true)
   return respond(req,202,{success:true,approval_pending:true,message:"Approval is recorded. An authorized operator can safely retry this action if processing does not complete."});
  return respond(req,200,{success:true,revoked:true,message:"The withdrawal has been completed and the request is no longer contactable."});
 }catch{
  return respond(req,500,{success:false,error:"Privacy approval could not be completed."});
 }
});
