import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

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

function scoreBuyerRequest(requirement: string, budget: string, timeline: string) {
  const text = requirement.toLowerCase().normalize("NFKC");
  let score = 45;
  const reasons: string[] = ["Customer submitted a specific requirement"];
  if (/\b(buy|purchase|order|need|looking for|hire|book|rent|repair|install|quote|quotation|chahiye|lena hai|kharid|banwana|karwana)\b|चाहिए|खरीदना|लेना है|बनवाना|करवाना/i.test(text)) {
    score += 18; reasons.push("Direct buying or service intent");
  }
  if (budget) { score += 10; reasons.push("Budget provided"); }
  if (timeline) { score += 8; reasons.push("Timeline provided"); }
  if (/\b(urgent|today|tomorrow|asap|this week|immediately|aaj|abhi|jaldi)\b|आज|तुरंत|अभी|जल्दी/i.test(text + " " + timeline)) {
    score += 8; reasons.push("Urgency mentioned");
  }
  if (/\b\d+\b/.test(text)) { score += 4; reasons.push("Quantity or measurable detail present"); }
  if (text.length >= 80) score += 5;
  return { score: Math.min(score, 95), reasons };
}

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
    if (body.consent !== true) return respond(400, { success: false, error: "Please agree to share your request with relevant opted-in businesses." });
    if (category.length < 2 || location.length < 2 || requirement.length < 15 || name.length < 2 || (!phone && !email)) {
      return respond(400, { success: false, error: "Please provide category, location, requirement, name and phone or email." });
    }
    if (phone && !/^[+\d\s()-]{7,24}$/.test(phone)) return respond(400, { success: false, error: "Please enter a valid phone number." });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return respond(400, { success: false, error: "Please enter a valid email address." });
    if (/^(.)\1{19,}$/.test(requirement) || (requirement.match(/https?:\/\//gi) || []).length > 2 ||
      /\b(casino|lottery|crypto giveaway|earn money fast|click here now)\b/i.test(requirement)) {
      return respond(422, { success: false, error: "This request could not pass our spam checks." });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) return respond(500, { success: false, error: "Buyer request service is not configured." });
    const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    const contact = phone.replace(/\D/g, "") || email;
    const contactHash = await digest(contact);
    const normalizedCategory = category.toLowerCase().replace(/\s+/g, " ");
    const normalizedLocation = location.toLowerCase().replace(/\s+/g, " ");
    const day = new Date().toISOString().slice(0, 10);
    const dedupeKey = await digest([contactHash, normalizedCategory, normalizedLocation, day].join(":"));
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
    if (data?.duplicate) return respond(200, { success: true, duplicate: true, matched_business_count: 0, message: "A similar request from this contact was already submitted today." });
    return respond(201, {
      success: true,
      matched_business_count: Number(data?.matched_business_count || 0),
      message: Number(data?.matched_business_count || 0) > 0
        ? "Your requirement was shared with relevant opted-in local businesses."
        : "Your requirement was saved. No opted-in matching business was found in this area yet.",
      privacy: "Your contact details are shared only with the businesses matched to this request, up to five.",
    });
  } catch {
    return respond(400, { success: false, error: "Invalid request body." });
  }
});
