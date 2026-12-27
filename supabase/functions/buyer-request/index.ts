import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { scoreBuyerRequest } from "./scoring.ts";
import { createBuyerRequestDedupeKey } from "./identity.ts";
import { hasExplicitBuyerRequestConsent } from "./consent.ts";
import { hasMeaningfulBuyerCategory } from "./validation.ts";
import { configuredProvider, generateOtp, hmac, isOtpProviderConfigured, issueProof, normalizeContact, sha256, verifyProof, type OtpChannel } from "./otp.ts";

const allowedOrigins = new Set(["https://urbanbuying.com", "https://www.urbanbuying.com"]);
const isAllowedOrigin = (origin: string | null) => {
  if (!origin) return false;
  if (allowedOrigins.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === "https:" && parsed.origin === origin &&
      /^leadpilot1-[a-z0-9-]+-rgawande432-2767\.vercel\.app$/.test(parsed.hostname);
  } catch { return false; }
};
const corsHeaders = (origin: string | null) => ({
  ...(isAllowedOrigin(origin) && origin ? { "Access-Control-Allow-Origin": origin } : {}),
  "Vary": "Origin",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
});
const respond = (req: Request, status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), { status, headers: corsHeaders(req.headers.get("Origin")) });
const clean = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);

function normalizePayload(raw: Record<string, unknown>) {
  const category = clean(raw.category, 120);
  const location = clean(raw.customer_location || raw.location, 160);
  const requirement = clean(raw.requirement || raw.message, 2000);
  const name = clean(raw.customer_name || raw.name, 100);
  const phone = clean(raw.phone, 24);
  const email = clean(raw.email, 254).toLowerCase();
  const budget = clean(raw.budget, 120);
  const timeline = clean(raw.timeline, 120);
  if (!hasExplicitBuyerRequestConsent(raw.consent)) throw new Error("consent_required");
  if (!hasMeaningfulBuyerCategory(category) || location.length < 2 || requirement.length < 15 ||
      name.length < 2 || (!phone && !email)) throw new Error("invalid_payload");
  const phoneDigits = phone.replace(/\D/g, "");
  if (phone && (!/^[+\d\s()-]{7,24}$/.test(phone) || phoneDigits.length < 7 || phoneDigits.length > 15)) throw new Error("invalid_phone");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("invalid_email");
  if (/^(.)\1{19,}$/.test(requirement) || (requirement.match(/https?:\/\//gi) || []).length > 2 ||
      /\b(casino|lottery|crypto giveaway|earn money fast|click here now)\b/i.test(requirement)) throw new Error("spam");
  return { category, location, requirement, name, phone, email, budget, timeline, phoneDigits };
}
function getDb() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("service_unavailable");
  return createClient(url, key, { auth: { persistSession: false } });
}
function getOtpSecret() {
  const secret = Deno.env.get("BUYER_OTP_HMAC_SECRET");
  if (!secret || secret.length < 32) throw new Error("otp_not_configured");
  return secret;
}
function getProofToken(body: Record<string, unknown>) {
  const token = clean(body.proof, 4096);
  if (!token) throw new Error("proof_required");
  return token;
}
async function startOtp(req: Request, db: ReturnType<typeof getDb>, body: Record<string, unknown>) {
  const raw = body.payload;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return respond(req, 400, { success: false, error: "Invalid buyer request." });
  const data = normalizePayload(raw as Record<string, unknown>);
  const channel: OtpChannel = data.phone ? "phone" : "email";
  const destination = normalizeContact(channel, { phone: data.phone, email: data.email });
  const secret = getOtpSecret();
  const channelHash = await hmac(secret, ['urbanleads-otp-contact-v1', channel, channel === 'phone' ? destination.replace(/\D/g, '') : destination.toLowerCase()].join(':'));
  const env = (key: string) => Deno.env.get(key);
  if (!isOtpProviderConfigured(env)) return respond(req, 503, { success: false, error: "Verification delivery is unavailable. No request was submitted." });
  const provider = configuredProvider(env);
  const draftId = crypto.randomUUID();
  const challengeId = crypto.randomUUID();
  const contactHash = await sha256(data.phoneDigits || data.email);
  const day = new Date().toISOString().slice(0, 10);
  const dedupeKey = await createBuyerRequestDedupeKey(contactHash, data.category, data.location, data.requirement, day);
  const scoring = scoreBuyerRequest(data.requirement, data.budget, data.timeline);
  const payload = {
    category: data.category, customer_location: data.location, requirement: data.requirement,
    customer_name: data.name, phone: data.phone || null, email: data.email || null,
    budget: data.budget, timeline: data.timeline, contact_hash: contactHash, dedupe_key: dedupeKey,
    intent_score: scoring.score, consent_at: new Date().toISOString(),
    otp_channel_kind: channel, otp_channel_hash: channelHash,
  };
  const draft = await db.rpc("create_urbanleads_buyer_request_draft", { p_id: draftId, p_payload: payload });
  if (draft.error) return respond(req, 400, { success: false, error: "Unable to start verification." });
  const code = generateOtp();
  const codeHash = await hmac(secret, ["urbanleads-buyer-otp-v1", draftId, challengeId, channelHash, code].join(":"));
  const challenge = await db.rpc("create_urbanleads_buyer_request_otp", {
    p_id: challengeId, p_draft_id: draftId, p_channel_kind: channel,
    p_channel_hash: channelHash, p_code_hash: codeHash,
  });
  if (challenge.error) {
    await db.from("urbanleads_buyer_request_drafts").delete().eq("id", draftId);
    return respond(req, challenge.error.message?.includes("rate limit") ? 429 : 400, { success: false, error: "Unable to start verification. Please try later." });
  }
  try {
    await provider.send({ channel, destination, code, expiresInSeconds: 600 });
  } catch {
    await db.from("urbanleads_buyer_request_drafts").delete().eq("id", draftId);
    return respond(req, 503, { success: false, error: "Verification delivery is unavailable. No request was submitted." });
  }
  return respond(req, 200, { success: true, draft_id: draftId, challenge_id: challengeId, message: "A verification code was sent to the contact supplied with this request." });
}
async function verifyOtp(req: Request, db: ReturnType<typeof getDb>, body: Record<string, unknown>) {
  const draftId = clean(body.draft_id, 64), challengeId = clean(body.challenge_id, 64), code = clean(body.code, 6);
  if (!/^[0-9a-f-]{36}$/i.test(draftId) || !/^[0-9a-f-]{36}$/i.test(challengeId) || !/^\d{6}$/.test(code)) {
    return respond(req, 400, { success: false, error: "Invalid verification details." });
  }
  const secret = getOtpSecret();
  const { data: draft, error: draftError } = await db.from("urbanleads_buyer_request_drafts").select("payload").eq("id", draftId).is("submitted_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (draftError || !draft?.payload) return respond(req, 400, { success: false, error: "Verification could not be completed." });
  const channel: OtpChannel = draft.payload.phone ? "phone" : "email";
  const destination = normalizeContact(channel, draft.payload);
  const channelHash = await hmac(secret, ['urbanleads-otp-contact-v1', channel, channel === 'phone' ? destination.replace(/\D/g, '') : destination.toLowerCase()].join(':'));
  const candidateHash = await hmac(secret, ["urbanleads-buyer-otp-v1", draftId, challengeId, channelHash, code].join(":"));
  const verified = await db.rpc("verify_urbanleads_buyer_request_otp", {
    p_id: challengeId, p_draft_id: draftId, p_channel_hash: channelHash, p_candidate_hash: candidateHash,
  });
  if (verified.error || verified.data !== "verified") return respond(req, 400, { success: false, error: "The code is invalid, expired or locked." });
  const proof = await issueProof(secret, draftId, challengeId, channelHash);
  const parsed = await verifyProof(secret, proof, draftId, challengeId);
  if (!parsed.valid || !parsed.proofHash || !parsed.expiresAt) return respond(req, 500, { success: false, error: "Verification could not be completed." });
  const bound = await db.rpc("bind_urbanleads_buyer_request_otp_proof", {
    p_id: challengeId, p_draft_id: draftId, p_channel_hash: channelHash,
    p_proof_hash: parsed.proofHash, p_proof_expires_at: new Date(parsed.expiresAt).toISOString(),
  });
  if (bound.error || bound.data !== true) return respond(req, 400, { success: false, error: "Verification proof could not be issued." });
  return respond(req, 200, { success: true, proof, expires_at: new Date(parsed.expiresAt).toISOString() });
}
async function submitVerified(req: Request, db: ReturnType<typeof getDb>, body: Record<string, unknown>) {
  const draftId = clean(body.draft_id, 64), challengeId = clean(body.challenge_id, 64);
  if (!/^[0-9a-f-]{36}$/i.test(draftId) || !/^[0-9a-f-]{36}$/i.test(challengeId)) return respond(req, 400, { success: false, error: "Verification is required." });
  const verified = await verifyProof(getOtpSecret(), getProofToken(body), draftId, challengeId);
  if (!verified.valid || !verified.proofHash) return respond(req, 401, { success: false, error: "Verification proof is invalid or expired." });
  const result = await db.rpc("consume_urbanleads_buyer_request_otp_proof", {
    p_id: challengeId, p_draft_id: draftId, p_proof_hash: verified.proofHash,
  });
  if (result.error) return respond(req, 500, { success: false, error: "We could not submit this request right now." });
  if (result.data?.rate_limited) return respond(req, 429, { success: false, error: "Daily request limit reached. Please try again tomorrow." });
  if (result.data?.success === false) return respond(req, 409, { success: false, error: "Verification proof was already used or is no longer valid." });
  const count = Number(result.data?.matched_business_count || 0);
  return respond(req, result.data?.duplicate ? 200 : 201, {
    success: true, duplicate: result.data?.duplicate === true, request_id: result.data?.request_id || null, matched_business_count: count,
    pending_match: result.data?.pending_match === true || count === 0,
    message: count > 0 ? "Your requirement was shared with relevant opted-in local businesses." :
      "Your request and consent were saved securely. We will retry matching when an opted-in business becomes available; your contact details are not shared until a match is found.",
    privacy: "Your contact details are shared only with the businesses matched to this request, up to five.",
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req.headers.get("Origin")) });
  if (req.method !== "POST") return respond(req, 405, { success: false, error: "POST required" });
  try {
    const body: unknown = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return respond(req, 400, { success: false, error: "JSON object required" });
    const input = body as Record<string, unknown>;
    if (clean(input.website_check || input.websiteCheck, 200)) return respond(req, 202, { success: true, message: "Request received" });
    const operation = clean(input.operation, 20);
    const db = getDb();
    if (operation === "start") return await startOtp(req, db, input);
    if (operation === "verify") return await verifyOtp(req, db, input);
    if (operation === "submit") return await submitVerified(req, db, input);
    return respond(req, 400, { success: false, error: "OTP verification is required before submission." });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "otp_not_configured") return respond(req, 503, { success: false, error: "Buyer verification is not configured. No request was submitted." });
    if (message === "proof_required") return respond(req, 401, { success: false, error: "Verification is required." });
    return respond(req, 400, { success: false, error: "Invalid request or verification details." });
  }
});
