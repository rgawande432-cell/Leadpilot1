import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

function constantTimeEqual(a:string,b:string):boolean{
 if(a.length!==b.length)return false;
 let mismatch=0;
 for(let i=0;i<a.length;i++)mismatch|=a.charCodeAt(i)^b.charCodeAt(i);
 return mismatch===0;
}
const respond=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return respond(405,{success:false,error:"POST required"});
 const url=Deno.env.get("SUPABASE_URL"),serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 const workerSecret=Deno.env.get("BUYER_PRIVACY_WORKER_SECRET");
 if(!url||!serviceKey||!workerSecret||workerSecret.length<32)
  return respond(503,{success:false,error:"Worker unavailable."});
 if(!constantTimeEqual(req.headers.get("Authorization")||"","Bearer "+serviceKey)||
    !constantTimeEqual(req.headers.get("apikey")||"",serviceKey)||
    !constantTimeEqual(req.headers.get("x-urbanleads-worker-secret")||"",workerSecret))
  return respond(403,{success:false,error:"Private worker authorization required."});
 try{
  const body=await req.json();
  if(!body||typeof body!=="object"||Array.isArray(body))return respond(400,{success:false,error:"Invalid worker payload."});
  const approvalId=String((body as Record<string,unknown>).approval_id||"").trim();
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(approvalId))
   return respond(400,{success:false,error:"Invalid approval reference."});
  const db=createClient(url,serviceKey,{auth:{persistSession:false}});
  const {data,error}=await db.rpc("apply_urbanleads_buyer_withdrawal_approval",{p_approval_id:approvalId});
  if(error||data?.success!==true)return respond(409,{success:false,error:"Approved withdrawal could not be applied."});
  return respond(200,{success:true,revoked:data.revoked===true,already_applied:data.already_applied===true});
 }catch{
  return respond(500,{success:false,error:"Private revocation worker failed."});
 }
});
