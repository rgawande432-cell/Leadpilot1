import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildOwnerWhatsAppDrafts } from "./policy.js";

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
const headers = (origin: string | null) => ({
  ...(isAllowedOrigin(origin) && origin ? { "Access-Control-Allow-Origin": origin } : {}),
  "Vary": "Origin",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
});
const respond = (req: Request, status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: headers(req.headers.get("Origin")) });
const uuid = (value: unknown) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value ?? ""));

export async function handleRequest(req: Request, createClientImpl = createClient, env = Deno.env) {
  if (req.method === "OPTIONS") return new Response("ok", { headers: headers(req.headers.get("Origin")) });
  if (req.method !== "POST") return respond(req, 405, { success: false, error: "POST required." });

  try {
    const authorization = req.headers.get("Authorization") || "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token || token === authorization) return respond(req, 401, { success: false, error: "Sign in required." });

    const url = env.get("SUPABASE_URL");
    const serviceKey = env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) return respond(req, 503, { success: false, error: "Draft service unavailable." });
    const db = createClientImpl(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: userData, error: userError } = await db.auth.getUser(token);
    const user = userData?.user;
    if (userError || !user) return respond(req, 401, { success: false, error: "Sign in required." });

    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body) || !uuid(body.business_id)) {
      return respond(req, 400, { success: false, error: "A valid shop is required." });
    }
    const businessId = String(body.business_id);

    // Service-role access is contained here. Ownership is re-established from Auth,
    // never from browser-supplied owner IDs or user metadata.
    const { data: business, error: businessError } = await db.from("businesses")
      .select("id,name,owner_user_id,public_listing_enabled,buyer_requests_enabled")
      .eq("id", businessId).eq("owner_user_id", user.id).maybeSingle();
    if (businessError || !business) return respond(req, 404, { success: false, error: "Shop not found for this account." });
    if (business.public_listing_enabled !== true || business.buyer_requests_enabled !== true) {
      return respond(req, 403, { success: false, error: "Enable public listing and buyer-request opt-in in Business settings before preparing buyer follow-up drafts." });
    }

    const { data: matches, error: matchError } = await db.from("urbanleads_buyer_request_matches")
      .select("request_id,lead_id,match_score,created_at")
      .eq("business_id", businessId).order("created_at", { ascending: false }).limit(250);
    if (matchError) return respond(req, 503, { success: false, error: "Buyer matches are temporarily unavailable." });
    if (!matches?.length) return respond(req, 200, { success: true, drafts: [], safe_to_send: false, requires_owner_approval: true });

    const requestIds = [...new Set(matches.map(row => row.request_id).filter(Boolean))];
    const leadIds = [...new Set(matches.map(row => row.lead_id).filter(Boolean))];
    const [requestResult, leadResult] = await Promise.all([
      db.from("urbanleads_buyer_requests")
        .select("id,category,requirement,customer_location,customer_name,phone,consent_at,consent_text,created_at,consent_revoked_at,contact_verified_at,contact_verified_channel")
        .in("id", requestIds),
      db.from("leads")
        .select("id,business_id,name,phone,source,qualification_status")
        .eq("business_id", businessId).eq("source", "UrbanLeads Buyer Request").in("id", leadIds),
    ]);
    if (requestResult.error || leadResult.error) {
      return respond(req, 503, { success: false, error: "Buyer enquiry details are temporarily unavailable." });
    }

    // A verified withdrawal request is treated as a hold even before the privacy
    // operator completes revocation, preventing drafts during a pending withdrawal.
    const { data: withdrawalChallenges, error: withdrawalError } = await db.from("urbanleads_buyer_request_withdrawal_challenges")
      .select("request_id,verified_at,consumed_at")
      .in("request_id", requestIds).not("verified_at", "is", null).is("consumed_at", null);
    if (withdrawalError) return respond(req, 503, { success: false, error: "Buyer privacy status could not be verified. No drafts were prepared." });

    const result = buildOwnerWhatsAppDrafts({
      business,
      matches: (matches || []) as never[],
      requests: (requestResult.data || []) as never[],
      leads: (leadResult.data || []) as never[],
      pendingWithdrawals: (withdrawalChallenges || []) as never[],
    } as never);

    // Re-check immediately before returning drafts. A newly verified withdrawal
    // discovered during this request suppresses the affected draft (fail closed).
    const { data: latestWithdrawalChallenges, error: latestWithdrawalError } = await db
      .from("urbanleads_buyer_request_withdrawal_challenges")
      .select("request_id,verified_at,consumed_at")
      .in("request_id", requestIds).not("verified_at", "is", null).is("consumed_at", null);
    if (latestWithdrawalError) {
      return respond(req, 503, { success: false, error: "Buyer privacy status could not be re-verified. No drafts were prepared." });
    }
    const withdrawnRequestIds = new Set((latestWithdrawalChallenges || []).map(row => row.request_id));
    const safeDrafts = result.drafts.filter(draft => !withdrawnRequestIds.has(draft.requestRef));
    return respond(req, 200, {
      success: true,
      drafts: safeDrafts,
      safe_to_send: false,
      requires_owner_approval: true,
      message: "Drafts only. Review and approve each draft before copying it. No WhatsApp message is sent.",
    });
  } catch {
    return respond(req, 500, { success: false, error: "Unable to prepare buyer follow-up drafts." });
  }
}

if (import.meta.main) Deno.serve((req: Request) => handleRequest(req));
