import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { qualificationFromScore } from "./qualification.js";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const respond = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), { status, headers: cors });

const normalizePhone = (v = "") => String(v).replace(/\D/g, "");
const normalizeEmail = (v = "") => String(v).trim().toLowerCase();

function scoreLead(message: string, phone: string, email: string) {
  const text = message.toLowerCase().normalize("NFKC").replace(/\s+/g, " ").trim();
  const breakdown: Record<string, number> = {};
  const reasons: string[] = [];
  const has = (pattern: RegExp) => pattern.test(text);
  const directIntent = has(/\b(looking for|searching for|need (?:a|an|some|to buy|to hire|to book|help finding)|need\\s+(?!information|details|help|support)[a-z][a-z-]+|want (?:a|an|some)|want to (?:buy|purchase|hire|book|rent)|ready to buy|planning to buy|purchase|buying|buy|order|book(?:ing)?|hire|rent(?:al)?|lease|repair|fix|install|renovat(?:e|ion)|construct(?:ion)?|build(?:er|ing)?|request(?:ing)? (?:a )?(?:quote|quotation)|quote for|quotation for|estimate for|price (?:for|of)|cost of|budget for|available for|admission|enrol(?:l)?|chahiye|mujhe chahiye|lena hai|leni hai|lena chahta|kharid(?:na|ni|ne) hai|khareed(?:na|ni|ne) hai|banwana hai|karwana hai|kiraye par|booking chahiye|repair karwana|service karwani|rate chahiye|kitne ka|kitne ki|quotation chahiye)\b|मुझे चाहिए|चाहिए|खरीदना है|खरीदनी है|लेना है|लेनी है|बनवाना है|करवाना है|किराये पर|किराए पर|मरम्मत करवानी|बुकिंग चाहिए|कोटेशन चाहिए|कीमत बताएं|दाम बताएं|रेट बताएं|बजट है)/i);
  const budget = has(/(\b(budget|under|within|around|upto|up to|price range|₹|rs\.?\s*\d|inr\s*\d|\d[,.]?\d*\s*(?:k|lakh|lac|crore))\b|बजट|₹)/i);
  const urgency = has(/\b(urgent|urgently|asap|immediately|today|tomorrow|this week|within \d+ days|emergency|aaj|abhi|jaldi|turant)\b|तुरंत|आज ही|अभी|जल्दी|आपातकाल/i);
  const timeline = has(/\b(today|tomorrow|this week|next week|within \d+ days|by \d{1,2}\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|before)\b|आज|कल|इस हफ्ते|अगले हफ्ते/i);
  const quantity = has(/\b(\d+\s*(?:pcs?|pieces?|units?|sets?|nos?\.?|qty|quantity|sq\.?\s*ft|sqft|people|rooms?|flats?|months?|years?|kg|tons?))\b|\b(bulk|wholesale|multiple|quantity)\b|\d+\s*(?:पीस|नग|किलो|टन)/i);
  const specificity = text.length >= 45 && has(/\b(for my|for our|need it for|looking for a|looking for an|product|model|size|brand|service|home|office|shop|business|project|house|flat|car|phone|laptop|wedding|event|repair|installation|construction|renovation)\b|मेरे लिए|घर|दुकान|ऑफिस|प्रोजेक्ट|साइज|मॉडल/i);
  const location = has(/\b(in|at|near|around|from)\s+[a-z][a-z .-]{2,35}\b|\b(pune|mumbai|delhi|bengaluru|bangalore|hyderabad|chennai|kolkata|nagpur|nashik|thane|india)\b|में चाहिए|के पास|यहाँ|यहां/i);
  if (directIntent) { breakdown.direct_buying_intent = 35; reasons.push("Direct buying, hiring, booking or service requirement detected"); }
  if (budget) { breakdown.budget_signal = 15; reasons.push("Budget or price range mentioned"); }
  if (urgency) { breakdown.urgency = 12; reasons.push("Urgent requirement detected"); }
  if (timeline) { breakdown.timeline = 8; reasons.push("Purchase or service timeline mentioned"); }
  if (quantity) { breakdown.quantity = 8; reasons.push("Quantity or scope mentioned"); }
  if (specificity) { breakdown.requirement_detail = 10; reasons.push("Specific product, service or use case described"); }
  if (location) { breakdown.location_context = 5; reasons.push("Location context mentioned"); }
  if (text.length >= 35) { breakdown.message_detail = 4; reasons.push("Useful requirement detail provided"); }
  if (phone) { breakdown.phone_contactability = 5; reasons.push("Phone contact provided"); }
  if (email) { breakdown.email_contactability = 3; reasons.push("Email contact provided"); }
  let score = Object.values(breakdown).reduce((sum, value) => sum + value, 0);
  // Contact details or a long generic message must never turn into a high-intent buyer.
  if (!directIntent) score = Math.min(score, 39);
  score = Math.min(score, 100);
  const priority = score >= 70 ? "High" : score >= 40 ? "Medium" : "Low";
  const intentLevel = directIntent ? (score >= 70 ? "Strong buying signals" : "Buying intent detected") : "Intent not established";
  return {
    score, priority, intentLevel, breakdown, reasons,
    buyerIntentDetected: directIntent,
    disclaimer: "Evidence-based heuristic priority from the customer's submitted message; not a verified purchase or conversion probability."
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return respond(405, { success: false, error: "POST required" });

  try {
    const body = await req.json();
    // Honeypot: return a neutral success response to bots without saving a lead.
    if (String(body.website_check || body.websiteCheck || "").trim()) return respond(202, { success: true, message: "Enquiry accepted" });
    const businessId = String(body.business_id || body.businessId || "").trim();
    const name = String(body.name || "").trim();
    const phone = String(body.phone || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const message = String(body.message || "").trim();
    const source = String(body.source || "Website").trim().slice(0, 80);
    const consent = body.consent === true;
    const consentText = "I agree to share my contact details and enquiry with this business so they can respond to my request.";
    if (!consent) return respond(400, { success: false, error: "Consent is required before submitting this enquiry." });

    if (!businessId || !name || !message || (!phone && !email))
      return respond(400, { success: false, error: "Business ID, name, message and phone or email are required" });
    if (name.length > 100 || message.length > 2000)
      return respond(400, { success: false, error: "Name or message exceeds allowed length" });
    if (phone && !/^[+\d\s()-]{7,20}$/.test(phone))
      return respond(400, { success: false, error: "Invalid phone number" });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return respond(400, { success: false, error: "Invalid email address" });
    if (/^(.)\1{19,}$/.test(message))
      return respond(422, { success: false, error: "Message rejected by spam screening" });
    const links = message.match(/https?:\/\/\S+/gi) || [];
    if (links.length > 3 || /\b(casino|lottery|crypto giveaway|earn money fast|click here now)\b/i.test(message))
      return respond(422, { success: false, error: "Message rejected by spam screening" });

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) return respond(500, { success: false, error: "Server configuration unavailable" });
    const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    const { data: business, error: businessError } = await db
      .from("businesses").select("id").eq("id", businessId).maybeSingle();
    if (businessError) return respond(500, { success: false, error: "Could not verify business" });
    if (!business) return respond(404, { success: false, error: "Business not found" });

    // Rate limit repeat submissions by a hashed contact identifier; raw contact data is not stored in this table.
    const contactKey = normalizePhone(phone) || normalizeEmail(email);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(businessId + ":" + contactKey));
    const contactHash = Array.from(new Uint8Array(digest)).map(x => x.toString(16).padStart(2, "0")).join("");
    const { data: rateAllowed, error: rateError } = await db.rpc("leadpilot_check_intake_rate", { p_business_id: businessId, p_contact_hash: contactHash, p_limit: 5, p_window_minutes: 15 });
    if (rateError) return respond(500, { success: false, error: "Rate-limit validation failed" });
    if (!rateAllowed) return respond(429, { success: false, error: "Too many enquiry attempts from this contact. Please wait 15 minutes before retrying." });

    // Atomic duplicate check against normalized contact details, scoped to this business.
    const { data: duplicate, error: duplicateError } = await db.rpc("leadpilot_public_enquiry_duplicate", { p_business_id: businessId, p_phone: phone, p_email: email });
    if (duplicateError) return respond(500, { success: false, error: "Duplicate check failed" });
    if (duplicate) return respond(409, { success: false, duplicate: true, error: "An enquiry from this contact already exists" });

    const scoring = scoreLead(message, phone, email);
    const { score, priority } = scoring;
    const qualification = qualificationFromScore(score);
    const followupAt = new Date(Date.now() + qualification.delayHours * 60 * 60 * 1000).toISOString();
    const { data: lead, error: insertError } = await db.from("leads").insert({
      business_id: businessId, name, phone: phone || null, email: email || null,
      message, source, score, intent_level: scoring.intentLevel, score_breakdown: scoring.breakdown, score_reasons: scoring.reasons, score_disclaimer: scoring.disclaimer, status: "New", qualification_status: qualification.status, qualification_notes: qualification.note, followup_at: followupAt, consent_at: new Date().toISOString(), consent_text: consentText,
    }).select("id,business_id,name,email,phone,message,source,status,score,qualification_status,qualification_notes,followup_at,created_at").single();

    if (insertError?.code === "23505") return respond(409, { success: false, duplicate: true, error: "An enquiry from this contact already exists" });
    if (insertError) return respond(500, { success: false, error: "Could not save enquiry" });

    // The leads AFTER INSERT trigger already creates the owner notification.
    // Read it instead of attempting a duplicate insert (unique lead_id/type index).
    let notice = await db.from("leadpilot_notifications")
      .select("id").eq("lead_id", lead.id).eq("notification_type", "new_enquiry").maybeSingle();
    if (!notice.data && !notice.error) {
      const preview = String(lead.message || "").replace(/\\s+/g, " ").slice(0, 140);
      notice = await db.from("leadpilot_notifications").insert({
        business_id: businessId,
        lead_id: lead.id,
        notification_type: "new_enquiry",
        title: "New enquiry received",
        message: String(lead.name || "A customer") + " submitted an enquiry" + (preview ? ": " + preview : "") + ". Review it in your CRM.",
      }).select("id").maybeSingle();
      if (notice.error?.code === "23505") {
        notice = await db.from("leadpilot_notifications")
          .select("id").eq("lead_id", lead.id).eq("notification_type", "new_enquiry").maybeSingle();
      }
    }

    // Schedule a consent-based owner reminder; this never contacts the lead automatically.
    const { data: followup, error: followupError } = await db.from("leadpilot_followups").insert({
      business_id: businessId,
      lead_id: lead.id,
      lead_reference: lead.id,
      due_at: followupAt,
      note: qualification.note,
    }).select("id,due_at").single();

    return respond(201, { success: true, lead, priority, qualification: qualification.status, notificationCreated: !notice.error, notificationError: notice.error ? "Owner in-app notification could not be created; enquiry was saved." : null, followupScheduled: !followupError, followup: followup || null, followupError: followupError ? "Reminder scheduling failed; enquiry saved successfully." : null, intentLevel: scoring.intentLevel, scoreBreakdown: scoring.breakdown, scoreReasons: scoring.reasons, scoreDisclaimer: scoring.disclaimer });
  } catch (_error) {
    return respond(400, { success: false, error: "Invalid request body" });
  }
});
