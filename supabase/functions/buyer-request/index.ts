import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { scoreBuyerRequest } from "./scoring.ts";
import { createBuyerRequestDedupeKey } from "./identity.ts";
import { hasExplicitBuyerRequestConsent } from "./consent.ts";
import { hasMeaningfulBuyerCategory } from "./validation.ts";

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

    const category = clean(payload.category, 120);
    const location = clean(payload.customer_location || payload.location, 160);
    const requirement = clean(payload.requirement || payload.message, 2000);
    const name = clean(payload.customer_name || payload.name, 100);
    const phone = clean(payload.phone, 24);
    const email = clean(payload.email, 254).toLowerCase();
    const budget = clean(payload.budget, 120);
    const timeline = clean(payload.timeline, 120);
    const preferredContactMethod = clean(payload.preferred_contact_method, 32) || "no_preference";
    const allowedContactMethods = new Set(["phone_call", "whatsapp", "email", "no_preference"]);
    if (!allowedContactMethods.has(preferredContactMethod)) {
      return respond(req, 400, { success: false, error: "Choose phone call, WhatsApp, email or no preference." });
    }
    if (!hasExplicitBuyerRequestConsent(payload.consent)) return respond(req, 400, { success: false, error: "Please agree to share your request with relevant opted-in businesses." });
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

    const contact = phoneDigits || email;
    const contactHash = await digest(contact);
    const day = new Date().toISOString().slice(0, 10);
    const dedupeKey = await createBuyerRequestDedupeKey(contactHash, category, location, requirement, day);
    const scoring = scoreBuyerRequest(requirement, budget, timeline);

    const { data, error } = await db.rpc("submit_urbanleads_buyer_request", {
      p_payload: {
        category, customer_location: location, requirement, customer_name: name,
        phone: phone || null, email: email || null, budget, timeline,
        contact_hash: contactHash, dedupe_key: dedupeKey,
        intent_score: scoring.score, consent_at: new Date().toISOString(),
      },
    });
    if (error) {
      console.error("buyer request RPC failed", error.message);
      return respond(req, 500, { success: false, error: "We could not process this request right now. Please try again later." });
    }
    if (data?.rate_limited) return respond(req, 429, { success: false, error: "Daily request limit reached. Please try again tomorrow." });

    // Persist the explicit preference against the deterministic request key.
    // This also updates an idempotent duplicate retry; legacy clients default safely.
    const { error: preferenceError } = await db
      .from("urbanleads_buyer_requests")
      .update({ preferred_contact_method: preferredContactMethod })
      .eq("dedupe_key", dedupeKey);
    if (preferenceError) {
      console.error("buyer contact preference persistence failed", preferenceError.message);
      return respond(req, 500, { success: false, error: "Your request was received, but the contact preference could not be saved. Please retry the same request." });
    }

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
