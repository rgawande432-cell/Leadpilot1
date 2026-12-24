import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { configuredProvider, generateOtp, hmac, isOtpProviderConfigured, issueProof, normalizeContact, verifyProof, type OtpChannel } from "../buyer-request/otp.ts";

const allowedOrigins = new Set(["https://urbanbuying.com","https://www.urbanbuying.com"]);
const headers = (origin: string | null) => ({
 ...(origin && allowedOrigins.has(origin) ? {"Access-Control-Allow-Origin":origin} : {}),
 "Vary":"Origin",
 "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type",
 "Access-Control-Allow-Methods":"POST, OPTIONS",
 "Content-Type":"application/json","Cache-Control":"no-store",
});
const respond=(req:Request,status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:headers(req.headers.get("Origin"))});
const clean=(v:unknown,n:number)=>String(v??"").trim().slice(0,n);
const uuid=(v:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const generic={success:true,message:"If this request is eligible, a verification code will be sent only to its previously verified contact. Check that contact and enter the code here."};
function secret(){const value=Deno.env.get("BUYER_OTP_HMAC_SECRET");if(!value||value.length<32)throw new Error("verification_unavailable");return value;}
function dbClient(){const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(!url||!key)throw new Error("service_unavailable");return createClient(url,key,{auth:{persistSession:false}});}
function provider(){const env=(key:string)=>Deno.env.get(key);if(!isOtpProviderConfigured(env))throw new Error("verification_unavailable");return configuredProvider(env);}
async function storedContact(db:ReturnType<typeof dbClient>,requestId:string,signingKey:string){
 const {data,error}=await db.from("urbanleads_buyer_requests")
  .select("phone,email,contact_verified_at,contact_verified_channel,contact_verified_hash,consent_revoked_at")
  .eq("id",requestId).maybeSingle();
 if(error||!data||!data.contact_verified_at||data.consent_revoked_at)return null;
 const channel=data.contact_verified_channel as OtpChannel;
 if(channel!=="phone"&&channel!=="email")return null;
 const destination=normalizeContact(channel,{phone:data.phone,email:data.email});
 const normalized=channel==="phone"?destination.replace(/\D/g,""):destination.toLowerCase();
 const channelHash=await hmac(signingKey,["urbanleads-otp-contact-v1",channel,normalized].join(":"));
 if(channelHash!==data.contact_verified_hash)return null;
 return {channel,destination,channelHash};
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:headers(req.headers.get("Origin"))});
 if(req.method!=="POST")return respond(req,405,{success:false,error:"POST required"});
 try{
  const body=await req.json();
  if(!body||typeof body!=="object"||Array.isArray(body))return respond(req,400,{success:false,error:"Invalid request."});
  const input=body as Record<string,unknown>,operation=clean(input.operation,24);
  const requestId=clean(input.request_id,64),challengeId=clean(input.challenge_id,64);
  if(!uuid(requestId))return respond(req,202,generic);
  const db=dbClient(),key=secret();
  if(operation==="start"){
   const send=provider();
   const id=crypto.randomUUID();
   const contact=await storedContact(db,requestId,key);
   if(!contact)return respond(req,202,{...generic,challenge_id:id});
   const code=generateOtp();
   const codeHash=await hmac(key,["urbanleads-buyer-withdrawal-v1",requestId,id,contact.channelHash,code].join(":"));
   const {error}=await db.rpc("create_urbanleads_buyer_withdrawal_challenge",{
    p_request_id:requestId,p_challenge_id:id,p_channel_kind:contact.channel,
    p_channel_hash:contact.channelHash,p_code_hash:codeHash,
   });
   if(error)return respond(req,503,{success:false,message:"Privacy verification is temporarily unavailable. No withdrawal action was taken."});
   try{await send.send({channel:contact.channel,destination:contact.destination,code,expiresInSeconds:600});}
   catch{
     await db.from("urbanleads_buyer_request_withdrawal_challenges").delete().eq("id",id);
     return respond(req,503,{success:false,message:"Privacy verification is temporarily unavailable. No withdrawal action was taken."});
    }
   return respond(req,202,{...generic,challenge_id:id});
  }
  if(operation==="verify"){
   if(!uuid(challengeId))return respond(req,202,{success:false,message:"The verification could not be completed. Request a new code if needed."});
   const code=clean(input.code,6);
   if(!/^\d{6}$/.test(code))return respond(req,400,{success:false,message:"Enter the six-digit verification code."});
   const contact=await storedContact(db,requestId,key);
   if(!contact)return respond(req,202,{success:false,message:"The verification could not be completed. Request a new code if needed."});
   const codeHash=await hmac(key,["urbanleads-buyer-withdrawal-v1",requestId,challengeId,contact.channelHash,code].join(":"));
   const {data,error}=await db.rpc("verify_urbanleads_buyer_withdrawal_challenge",{
    p_challenge_id:challengeId,p_request_id:requestId,p_channel_hash:contact.channelHash,p_candidate_hash:codeHash,
   });
   if(error||data!=="verified")return respond(req,202,{success:true,message:"The code could not be verified. Request a new code if needed."});
   const proof=await issueProof(key,requestId,challengeId,contact.channelHash);
   const parsed=await verifyProof(key,proof,requestId,challengeId);
   if(!parsed.valid||!parsed.proofHash||!parsed.expiresAt)return respond(req,503,{success:false,message:"Verification could not be completed."});
   const bound=await db.rpc("bind_urbanleads_buyer_withdrawal_proof",{
    p_challenge_id:challengeId,p_request_id:requestId,p_channel_hash:contact.channelHash,
    p_proof_hash:parsed.proofHash,p_proof_expires_at:new Date(parsed.expiresAt).toISOString(),
   });
   if(bound.error||bound.data!==true)return respond(req,202,{success:true,message:"The code could not be verified. Request a new code if needed."});
   return respond(req,200,{success:true,withdrawal_reference:challengeId,message:"Your identity has been verified. Your withdrawal request is awaiting privacy-team review; sharing will be stopped after approval."});
  }
  return respond(req,400,{success:false,error:"Unsupported operation."});
 }catch{
  return respond(req,503,{success:false,message:"Privacy verification is temporarily unavailable. No withdrawal action was taken."});
 }
});
