import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const respond = (status:number, body:unknown) => new Response(JSON.stringify(body), {status,headers:cors});
const policyVersion = "urbanleads-human-intelligence-v1";
const validHttps = (value:unknown) => {
  try {
    const u = new URL(String(value ?? "").trim());
    return u.protocol === "https:" && !!u.hostname.includes(".") && !u.username && !u.password &&
      !["localhost","127.0.0.1","::1"].includes(u.hostname);
  } catch { return false; }
};
const hasLocalityEvidence = (value:unknown) =>
  Array.isArray(value) && value.some((x:any) => x && typeof x === "object" &&
    String(x.city || x.locality || "").trim() && String(x.evidence || "").trim());
const parseDate = (value:unknown) => {
  const n = Date.parse(String(value ?? ""));
  return Number.isFinite(n) ? n : NaN;
};
const noContactData = (value:string) =>
  !/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(value) &&
  !/(?:\+?91[\s-]?)?[6-9]\d{9}\b/.test(value);

Deno.serve(async (req:Request) => {
  if (req.method === "OPTIONS") return new Response("ok",{headers:cors});
  if (req.method !== "POST") return respond(405,{success:false,error:"POST required"});
  const raw = await req.text();
  if (raw.length > 16000) return respond(413,{success:false,error:"Request too large"});
  const authorization = req.headers.get("Authorization") || "";
  const token = authorization.replace(/^Bearer\s+/i,"").trim();
  if (!token) return respond(401,{success:false,error:"Authentication required"});
  const url = Deno.env.get("SUPABASE_URL"), anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return respond(500,{success:false,error:"Server configuration unavailable"});
  const authClient = createClient(url,anonKey,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:userData,error:userError} = await authClient.auth.getUser(token);
  const user = userData?.user;
  if (userError || !user) return respond(401,{success:false,error:"Session is invalid or expired"});
  const db = createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
  try {
    const body = JSON.parse(raw || "{}");
    const businessId = String(body.businessId || "").trim();
    const prospectId = String(body.prospectId || "").trim();
    if (!businessId || !prospectId) return respond(400,{success:false,error:"Business and prospect are required"});
    const {data:business,error:businessError} = await db.from("businesses")
      .select("id,owner_user_id,business_type,niche,location").eq("id",businessId).maybeSingle();
    if (businessError) return respond(500,{success:false,error:"Business access could not be checked"});
    if (!business || business.owner_user_id !== user.id) return respond(403,{success:false,error:"Business owner access required"});
    const {data:prospect,error:prospectError} = await db.from("leadpilot_public_prospects")
      .select("id,business_id,signal_id,title,source_url,evidence_summary,score,status,contact_verified_at,location_evidence")
      .eq("id",prospectId).eq("business_id",businessId).maybeSingle();
    if (prospectError) return respond(500,{success:false,error:"Prospect could not be loaded"});
    if (!prospect || prospect.status === "dismissed") return respond(404,{success:false,error:"Active prospect not found"});
    const {data:signal,error:signalError} = await db.from("ai_discovery_signals")
      .select("id,intent_type,signal_date,verification_status,evidence,source_url,location_evidence")
      .eq("id",prospect.signal_id).eq("business_id",businessId).maybeSingle();
    if (signalError) return respond(500,{success:false,error:"Source evidence could not be loaded"});
    const dateMs = parseDate(signal?.signal_date);
    const ageDays = Number.isFinite(dateMs) ? Math.floor((Date.now()-dateMs)/86400000) : null;
    const checks = {
      source_url_valid: validHttps(prospect.source_url) && validHttps(signal?.source_url || prospect.source_url),
      source_date_fresh: ageDays !== null && ageDays >= 0 && ageDays <= 30,
      explicit_buyer_intent: signal?.intent_type === "explicit",
      category_context_present: !!String(business.niche || business.business_type || "").trim(),
      locality_evidence_present: hasLocalityEvidence(prospect.location_evidence) || hasLocalityEvidence(signal?.location_evidence),
      contact_owner_verified: !!prospect.contact_verified_at,
    };
    const warnings = Object.entries(checks).filter(([,ok])=>!ok).map(([key])=>key);
    if (body.action === "analyze") return respond(200,{
      success:true,agent:"Human Intelligence Review Assistant",mode:"evidence-based deterministic review",
      policyVersion,prospect:{id:prospect.id,title:prospect.title,score:prospect.score,status:prospect.status},
      checks,warnings,ageDays,
      recommendation:warnings.length ? "needs_human_verification" : "ready_for_human_decision",
      explanation:warnings.length
        ? "One or more required evidence checks are missing. Do not promote this candidate."
        : "Source, freshness, explicit intent, category, locality and owner contact-verification checks passed. A human must still confirm buyer intent and consent.",
      sideEffects:{createsCrmLead:false,sendsOutreach:false}
    });
    if (body.action !== "record_review") return respond(400,{success:false,error:"Unsupported action"});
    const decision = String(body.decision || "");
    if (!["approved_for_manual_crm_review","rejected"].includes(decision)) return respond(400,{success:false,error:"Invalid review decision"});
    const key = String(body.idempotencyKey || "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key)) return respond(400,{success:false,error:"A UUID idempotency key is required"});
    const intent = body.buyerIntentConfirmed === true;
    const sourceReviewed = body.sourceEvidenceReviewed === true;
    const consent = body.consentGranted === true;
    const channel = ["phone","email","whatsapp"].includes(String(body.consentChannel)) ? String(body.consentChannel) : null;
    const contactUrl = String(body.contactEvidenceUrl || "").trim();
    const consentUrl = String(body.consentEvidenceUrl || "").trim();
    const note = String(body.reasonCode || "").trim();
    if (!/^[a-z0-9_]{3,60}$/.test(note)) return respond(400,{success:false,error:"Choose a valid review reason"});
    if (decision === "approved_for_manual_crm_review") {
      if (warnings.length) return respond(422,{success:false,error:"Evidence checks are incomplete",checks,warnings});
      if (!intent || !sourceReviewed || !consent || !channel || body.consentPurpose !== "buyer_enquiry_follow_up" ||
          !validHttps(contactUrl) || !validHttps(consentUrl))
        return respond(422,{success:false,error:"Human confirmation, contact evidence, and explicit channel-specific consent evidence are required"});
    }
    if ((contactUrl && !validHttps(contactUrl)) || (consentUrl && !validHttps(consentUrl))) return respond(400,{success:false,error:"Evidence links must be valid HTTPS URLs"});
    const {data:existing} = await db.from("leadpilot_prospect_review_events")
      .select("id,decision,created_at").eq("business_id",businessId).eq("idempotency_key",key).maybeSingle();
    if (existing) return respond(200,{success:true,replayed:true,review:existing,sideEffects:{createsCrmLead:false,sendsOutreach:false}});
    const {data:saved,error:saveError} = await db.from("leadpilot_prospect_review_events").insert({
      business_id:businessId,prospect_id:prospectId,reviewer_user_id:user.id,decision,
      buyer_intent_confirmed:intent,source_evidence_reviewed:sourceReviewed,consent_granted:consent,
      consent_purpose:consent ? "buyer_enquiry_follow_up" : null,consent_channel:consent ? channel : null,
      contact_evidence_url:contactUrl || null,consent_evidence_url:consentUrl || null,
      reason_code:note,policy_version:policyVersion,idempotency_key:key
    }).select("id,decision,created_at").single();
    if (saveError) {
      if (saveError.code === "23505") return respond(409,{success:false,error:"Review request already processed"});
      return respond(500,{success:false,error:"Review could not be saved"});
    }
    return respond(200,{success:true,review:saved,sideEffects:{createsCrmLead:false,sendsOutreach:false}});
  } catch {
    return respond(400,{success:false,error:"Invalid review request"});
  }
});
