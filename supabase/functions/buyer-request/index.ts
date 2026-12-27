import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { scoreBuyerRequest } from "./scoring.ts";
import { createBuyerRequestDedupeKey } from "./identity.ts";
import { hasExplicitBuyerRequestConsent } from "./consent.ts";
import { hasMeaningfulBuyerCategory } from "./validation.ts";
import { validateConstructionPurchase } from "./construction.ts";
import { createBuyerOtpChallenge, buyerOtpCandidateHash, deliverBuyerOtp, type BuyerOtpDeliveryAdapter } from "./otp.ts";
import { hashBuyerOtpChannel, resolveBuyerOtpChannel, submitBuyerRequestWithVerifiedOtp } from "./otp-flow.ts";

const allowedOrigins = new Set(["https://urbanbuying.com", "https://www.urbanbuying.com"]);
const isAllowedOrigin = (origin: string | null) => {
  if (!origin) return false;
  if (allowedOrigins.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === "https:" && parsed.origin === origin
      && /^leadpilot1-[a-z0-9-]+-rgawande432-2767\.vercel\.app$/.test(parsed.hostname);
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
const digest = async (value: string) => {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes)).map((x) => x.toString(16).padStart(2, "0")).join("");
};

// No delivery provider is approved/configured; production OTP issuance remains fail-closed.
function getBuyerOtpDeliveryAdapter(): BuyerOtpDeliveryAdapter | null { return null; }

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req.headers.get("Origin")) });
  if (req.method !== "POST") return respond(req, 405, { success: false, error: "POST required" });

  try {
    const body: unknown = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return respond(req, 400, { success: false, error: "JSON object required" });
    }
    const payload = body as Record<string, unknown>;
    if (clean(payload.website_check || payload.websiteCheck, 200)) {
      return respond(req, 202, { success: true, message: "Request received" });
    }

    const action = clean(payload.action, 24);
    if (action === "otp_start" || action === "otp_verify") {
      const phoneForOtp = clean(payload.phone, 24);
      const emailForOtp = clean(payload.email, 254).toLowerCase();
      const preferenceForOtp = clean(payload.preferred_contact_method || "no_preference", 24);
      const selected = resolveBuyerOtpChannel(preferenceForOtp, phoneForOtp, emailForOtp);
      if (!selected) return respond(req, 400, { success: false, error: "Provide the contact detail required by your preferred response method." });
      const otpUrl = Deno.env.get("SUPABASE_URL");
      const otpServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      if (!otpUrl || !otpServiceKey) return respond(req, 500, { success: false, error: "Buyer request service is not configured." });
      const otpDb = createClient(otpUrl, otpServiceKey, { auth: { persistSession: false } });
      if (selected.channel === "phone" && (selected.destination.length < 7 || selected.destination.length > 15)) {
        return respond(req, 400, { success: false, error: "Enter a valid phone number before verification." });
      }
      if (selected.channel === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(selected.destination)) {
        return respond(req, 400, { success: false, error: "Enter a valid email address before verification." });
      }
      const channelHash = await hashBuyerOtpChannel(selected.channel, selected.destination);

      if (action === "otp_start") {
        const adapter = getBuyerOtpDeliveryAdapter();
        if (!adapter) return respond(req, 503, { success: false, error: "Contact verification delivery is not configured. Your request has not been submitted." });
        const signingKey = Deno.env.get("URBANLEADS_BUYER_OTP_SIGNING_KEY") || "";
        const challengeId = crypto.randomUUID();
        const challenge = await createBuyerOtpChallenge(challengeId, signingKey);
        const { error: createError } = await otpDb.rpc("create_urbanleads_buyer_otp_challenge", {
          p_challenge_id: challengeId, p_channel_kind: selected.channel,
          p_channel_hash: channelHash, p_code_hash: challenge.codeHash,
        });
        if (createError) return respond(req, 429, { success: false, error: "A verification code could not be issued. Please wait and retry." });
        try {
          const delivery = await deliverBuyerOtp(adapter, { channel: selected.channel, destination: selected.destination, code: challenge.code });
          if (delivery.status !== "accepted") return respond(req, 503, { success: false, error: "Contact verification delivery is not configured." });
        } catch {
          return respond(req, 502, { success: false, error: "Verification delivery failed. Your request has not been submitted." });
        }
        return respond(req, 202, { success: true, challenge_id: challengeId, channel: selected.channel, expires_in_seconds: 600 });
      }

      const challengeId = clean(payload.otp_challenge_id, 64);
      const code = String(payload.otp_code ?? "").trim();
      if (!challengeId || !/^\d{6}$/.test(code)) return respond(req, 400, { success: false, error: "Enter the six-digit verification code." });
      const signingKey = Deno.env.get("URBANLEADS_BUYER_OTP_SIGNING_KEY") || "";
      if (signingKey.length < 32) return respond(req, 503, { success: false, error: "Contact verification is not configured." });
      const candidateHash = await buyerOtpCandidateHash(challengeId, code, signingKey);
      const { data: verification, error: verifyError } = await otpDb.rpc("verify_urbanleads_buyer_otp_challenge", {
        p_challenge_id: challengeId, p_channel_hash: channelHash, p_candidate_hash: candidateHash,
      });
      if (verifyError) return respond(req, 500, { success: false, error: "Verification could not be checked. Please retry." });
      if (verification !== "verified") return respond(req, 400, { success: false, error: "The code is invalid, expired, locked or already used." });
      return respond(req, 200, { success: true, verified: true, challenge_id: challengeId, channel: selected.channel });
    }

    const category = clean(payload.category, 120);
    const vertical = clean(payload.vertical, 40).toLowerCase();
    const quantity = clean(payload.quantity, 40);
    const unit = clean(payload.unit, 40);
    const location = clean(payload.customer_location || payload.location, 160);
    const requirement = clean(payload.requirement || payload.message, 2000);
    const name = clean(payload.customer_name || payload.name, 100);
    const phone = clean(payload.phone, 24);
    const email = clean(payload.email, 254).toLowerCase();
    const preferredContactMethod = clean(payload.preferred_contact_method || "no_preference", 24);
    const budget = clean(payload.budget, 120);
    const timeline = clean(payload.timeline, 120);
    if (!["phone_call", "whatsapp", "email", "no_preference"].includes(preferredContactMethod)) return respond(req, 400, { success: false, error: "Please choose a valid contact preference." });
    if (!hasExplicitBuyerRequestConsent(payload.consent)) return respond(req, 400, { success: false, error: "Please agree to share your request with relevant opted-in businesses." });
    if (vertical === "construction") {
      const constructionCheck = validateConstructionPurchase(category, quantity, unit);
      if (!constructionCheck.valid) return respond(req, 400, { success: false, error: constructionCheck.reason });
    }
    if (!hasMeaningfulBuyerCategory(category) || location.length < 2 || requirement.length < 15 || name.length < 2 || (!phone && !email)) {
      return respond(req, 400, { success: false, error: "Please provide category, location, requirement, name and phone or email." });
    }
    const phoneDigits = phone.replace(/\D/g, "");
    if (phone && (!/^[+\d\s()-]{7,24}$/.test(phone) || phoneDigits.length < 7 || phoneDigits.length > 15)) {
      return respond(req, 400, { success: false, error: "Please enter a valid phone number with 7 to 15 digits." });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return respond(req, 400, { success: false, error: "Please enter a valid email address." });
    if (/^(.)\1{19,}$/.test(requirement) || (requirement.match(/https?:\/\//gi) || []).length > 2 ||
      /\b(casino|lottery|crypto giveaway|earn money fast|click here now)\b/i.test(requirement)) {
      return respond(req, 422, { success: false, error: "This request could not pass our spam checks." });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) return respond(req, 500, { success: false, error: "Buyer request service is not configured." });
    const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    const selectedOtpChannel = resolveBuyerOtpChannel(preferredContactMethod, phone, email);
    const challengeId = clean(payload.otp_challenge_id, 64);
    const submittedOtpChannel = clean(payload.otp_channel, 10);
    if (!selectedOtpChannel || !challengeId || submittedOtpChannel !== selectedOtpChannel.channel) {
      return respond(req, 401, { success: false, error: "Verify the same contact method before submitting your request." });
    }
    const channelHash = await hashBuyerOtpChannel(selectedOtpChannel.channel, selectedOtpChannel.destination);
    // Hash and share only the exact contact channel the buyer has verified.
    const verifiedPhone = selectedOtpChannel.channel === "phone" ? phone : null;
    const verifiedEmail = selectedOtpChannel.channel === "email" ? email : null;
    const contactHash = await digest(selectedOtpChannel.destination);
    const day = new Date().toISOString().slice(0, 10);
    const dedupeKey = await createBuyerRequestDedupeKey(contactHash, category, location, requirement, day);
    const scoring = scoreBuyerRequest(requirement, budget, timeline);
    const submission = await submitBuyerRequestWithVerifiedOtp(
      async (rpcName, args) => await db.rpc(rpcName, args),
      {
        category, customer_location: location, requirement, customer_name: name,
        phone: verifiedPhone, email: verifiedEmail, budget, timeline,
        contact_hash: contactHash, dedupe_key: dedupeKey,
        intent_score: scoring.score, consent_at: new Date().toISOString(),
        preferred_contact_method: preferredContactMethod, otp_channel: selectedOtpChannel.channel,
      },
      challengeId,
      channelHash,
    );
    const data = submission.data as any;
    const error = submission.error as { message?: string } | null;
    if (error) {
      console.error("buyer request RPC failed", error.message);
      return respond(req, 500, { success: false, error: "We could not process this request right now. Please try again later." });
    }
    if (data?.rate_limited) return respond(req, 429, { success: false, error: "Daily request limit reached. Please try again tomorrow." });
    if (data?.duplicate) {
      const matchedCount = Number(data?.matched_business_count || 0);
      const pendingMatch = data?.pending_match === true;
      return respond(req, 200, {
        success: true,
        duplicate: true,
        matched_business_count: matchedCount,
        pending_match: pendingMatch,
        message: matchedCount > 0
          ? "This request was already processed and shared with relevant opted-in businesses."
          : pendingMatch
            ? "This request was already saved. We will retry matching when an opted-in business becomes available; your contact details are not shared until a match is found."
            : "This request was already processed. Please contact support if you need help with its status.",
        privacy: "Your contact details are shared only with the businesses matched to this request, up to five.",
      });
    }
    const matchedCount = Number(data?.matched_business_count || 0);
    const pendingMatch = data?.pending_match === true || matchedCount === 0;
    return respond(req, 201, {
      success: true,
      matched_business_count: matchedCount,
      pending_match: pendingMatch,
      message: matchedCount > 0
        ? "Your requirement was shared with relevant opted-in local businesses."
        : "Your request and consent were saved securely. We will retry matching when an opted-in business becomes available; your contact details are not shared until a match is found.",
      privacy: "Your contact details are shared only with the businesses matched to this request, up to five.",
    });
  } catch {
    return respond(req, 400, { success: false, error: "Invalid request body." });
  }
});
