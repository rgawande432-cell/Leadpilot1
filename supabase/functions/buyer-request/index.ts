import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { scoreBuyerRequest } from "./scoring.ts";
import { createBuyerRequestDedupeKey } from "./identity.ts";
import { hasExplicitBuyerRequestConsent } from "./consent.ts";
import { hasMeaningfulBuyerCategory } from "./validation.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const respond = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), { status, headers: cors });

const clean = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);
const digest = async (value: string) => {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes)).map((x) => x.toString(16).padStart(2, "0")).join("");
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return respond(405, { success: false, error: "POST required" });

  try {
    const body = await req.json();
    if (clean(body.website_check || body.websiteCheck, 200)) {
      return respond(202, { success: true, message: "Request received" });
    }

    const category = clean(body.category, 120);
    const location = clean(body.customer_location || body.location, 160);
    const requirement = clean(body.requirement || body.message, 2000);
    const name = clean(body.customer_name || body.name, 100);
    const phone = clean(body.phone, 24);
    const email = clean(body.email, 254).toLowerCase();
    const budget = clean(body.budget, 120);
    const timeline = clean(body.timeline, 120);
    if (!hasExplicitBuyerRequestConsent(body.consent)) return respond(400, { success: false, error: "Please agree to share your request with relevant opted-in businesses." });
    if (!hasMeaningfulBuyerCategory(category) || location.length < 2 || requirement.length < 15 || name.length < 2 || (!phone && !email)) {
      return respond(400, { success: false, error: "Please provide category, location, requirement, name and phone or email." });
    }
    const phoneDigits = phone.replace(/\D/g, "");
    if (phone && (!/^[+\d\s()-]{7,24}$/.test(phone) || phoneDigits.length < 7 || phoneDigits.length > 15)) {
      return respond(400, { success: false, error: "Please enter a valid phone number with 7 to 15 digits." });
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return respond(400, { success: false, error: "Please enter a valid email address." });
    if (/^(.)\1{19,}$/.test(requirement) || (requirement.match(/https?:\/\//gi) || []).length > 2 ||
      /\b(casino|lottery|crypto giveaway|earn money fast|click here now)\b/i.test(requirement)) {
      return respond(422, { success: false, error: "This request could not pass our spam checks." });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) return respond(500, { success: false, error: "Buyer request service is not configured." });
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
      return respond(500, { success: false, error: "We could not process this request right now. Please try again later." });
    }
    if (data?.rate_limited) return respond(429, { success: false, error: "Daily request limit reached. Please try again tomorrow." });
    if (data?.duplicate) return respond(200, { success: true, duplicate: true, matched_business_count: 0, message: "This request was already processed today. If no business matched earlier, try another area or submit again tomorrow." });
    return respond(201, {
      success: true,
      matched_business_count: Number(data?.matched_business_count || 0),
      message: Number(data?.matched_business_count || 0) > 0
        ? "Your requirement was shared with relevant opted-in local businesses."
        : "No opted-in matching business was found in this area, so this request was not saved or shared. Try a nearby area or check again later.",
      privacy: "Your contact details are shared only with the businesses matched to this request, up to five.",
    });
  } catch {
    return respond(400, { success: false, error: "Invalid request body." });
  }
});
