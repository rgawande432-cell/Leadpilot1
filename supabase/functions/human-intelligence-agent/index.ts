import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { assessHumanReview, validateHumanReviewSubmission, HUMAN_INTELLIGENCE_POLICY_VERSION } from "./policy.js";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const respond=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:cors});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return respond(405,{success:false,error:"POST required"});
 const raw=await req.text();if(raw.length>16000)return respond(413,{success:false,error:"Request too large"});
 const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"").trim();
 if(!token)return respond(401,{success:false,error:"Authentication required"});
 const url=Deno.env.get("SUPABASE_URL"),anonKey=Deno.env.get("SUPABASE_ANON_KEY"),serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anonKey||!serviceKey)return respond(500,{success:false,error:"Server configuration unavailable"});
 const authClient=createClient(url,anonKey,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:userData,error:userError}=await authClient.auth.getUser(token),user=userData?.user;
 if(userError||!user)return respond(401,{success:false,error:"Session is invalid or expired"});
 const db=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
 try{
  const body=JSON.parse(raw||"{}"),businessId=String(body.businessId||"").trim(),prospectId=String(body.prospectId||"").trim();
  if(!businessId||!prospectId)return respond(400,{success:false,error:"Business and prospect are required"});
  const {data:business,error:be}=await db.from("businesses").select("id,owner_user_id,business_type,niche,location").eq("id",businessId).maybeSingle();
  if(be)return respond(500,{success:false,error:"Business access could not be checked"});
  if(!business||business.owner_user_id!==user.id)return respond(403,{success:false,error:"Business owner access required"});
  const {data:prospect,error:pe}=await db.from("leadpilot_public_prospects").select("id,business_id,signal_id,title,source_url,evidence_summary,score,status,contact_verified_at,contact_verification_method,contact_verification_note,location_evidence").eq("id",prospectId).eq("business_id",businessId).maybeSingle();
  if(pe)return respond(500,{success:false,error:"Prospect could not be loaded"});
  if(!prospect||prospect.status==="dismissed")return respond(404,{success:false,error:"Active prospect not found"});
  const {data:signal,error:se}=await db.from("ai_discovery_signals").select("id,intent_type,signal_date,verification_status,evidence,source_url,location_evidence").eq("id",prospect.signal_id).eq("business_id",businessId).maybeSingle();
  if(se)return respond(500,{success:false,error:"Source evidence could not be loaded"});
  const assessment=assessHumanReview({business,prospect,signal:signal||{}});
  if(body.action==="analyze")return respond(200,{success:true,agent:"Human Intelligence Review Assistant",mode:"evidence-based deterministic review",prospect:{id:prospect.id,title:prospect.title,score:prospect.score,status:prospect.status},...assessment});
  if(body.action!=="record_review")return respond(400,{success:false,error:"Unsupported action"});
  const decision=String(body.decision||""),validation=validateHumanReviewSubmission({...body,decision,assessment});
  if(!validation.valid)return respond(422,{success:false,error:"Review blocked by policy",reasons:validation.reasons,checks:assessment.checks});
  const key=String(body.idempotencyKey);
  const {data:existing,error:ee}=await db.from("leadpilot_prospect_review_events").select("id,prospect_id,decision,created_at").eq("business_id",businessId).eq("idempotency_key",key).maybeSingle();
  if(ee)return respond(500,{success:false,error:"Review idempotency could not be checked"});
  if(existing){if(existing.prospect_id!==prospectId)return respond(409,{success:false,error:"Idempotency key was already used for another prospect"});return respond(200,{success:true,replayed:true,review:existing,sideEffects:validation});}
  const {data:saved,error:saveError}=await db.from("leadpilot_prospect_review_events").insert({
   business_id:businessId,prospect_id:prospectId,reviewer_user_id:user.id,decision,
   buyer_intent_confirmed:body.buyerIntentConfirmed===true,source_evidence_reviewed:body.sourceEvidenceReviewed===true,consent_granted:body.consentGranted===true,
   consent_purpose:body.consentGranted===true?"buyer_enquiry_follow_up":null,consent_channel:body.consentGranted===true?String(body.consentChannel):null,
   contact_evidence_url:String(body.contactEvidenceUrl||"").trim()||null,consent_evidence_url:String(body.consentEvidenceUrl||"").trim()||null,
   reason_code:String(body.reasonCode),policy_version:HUMAN_INTELLIGENCE_POLICY_VERSION,idempotency_key:key
  }).select("id,decision,created_at").single();
  if(saveError){if(saveError.code==="23505")return respond(409,{success:false,error:"Review request already processed"});return respond(500,{success:false,error:"Review could not be saved"});}
  return respond(200,{success:true,review:saved,sideEffects:validation});
 }catch{return respond(400,{success:false,error:"Invalid review request"});}
});
