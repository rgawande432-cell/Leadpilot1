import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigins = new Set(["https://urbanbuying.com", "https://www.urbanbuying.com"]);
const isAllowedOrigin = (origin: string | null) => {
  if (!origin) return false;
  if (allowedOrigins.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    return parsed.protocol === "https:" && parsed.origin === origin
      && /^leadpilot1-[a-z0-9-]+-rgawande432-2767\\.vercel\\.app$/.test(parsed.hostname);
  } catch { return false; }
};
const corsHeaders = (origin: string | null) => ({
  ...(isAllowedOrigin(origin) && origin ? { "Access-Control-Allow-Origin": origin } : {}),
  "Vary": "Origin",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
});
const respond = (req: Request, status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders(req.headers.get("Origin")) });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req.headers.get("Origin")) });
  if (req.method !== "POST") return respond(req, 405, { success: false, error: "POST required" });

  try {
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) {
      return respond(req, 401, { success: false, error: "Authentication required" });
    }
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) return respond(req, 500, { success: false, error: "Server configuration unavailable" });

    const token = authorization.slice(7);
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return respond(req, 401, { success: false, error: "Invalid session" });

    const { data: adminRow, error: adminError } = await admin
      .from("urbanbuying_service_admins")
      .select("user_id")
      .eq("user_id", authData.user.id)
      .maybeSingle();
    if (adminError) return respond(req, 500, { success: false, error: "Admin permission check failed" });
    if (!adminRow) return respond(req, 403, { success: false, error: "Service administration is not enabled for this account" });

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return respond(req, 400, { success: false, error: "Invalid JSON" });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return respond(req, 400, { success: false, error: "JSON object required" });
    }
    const payload = body as Record<string, unknown>;
    const action = String(payload.action || "");
    if (action === "list") {
      const { data, error } = await admin
        .from("urbanbuying_service_enquiries")
        .select("id,requester_user_id,business_id,business_name,service,target_location,indicative_budget,goal,status,created_at")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) return respond(req, 500, { success: false, error: "Could not load service enquiries" });
      return respond(req, 200, { success: true, enquiries: data || [] });
    }

    if (action === "update") {
      const id = String(payload.id || "");
      const status = String(payload.status || "");
      const allowed = ["submitted", "reviewing", "contacted", "in_progress", "completed", "closed"];
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !allowed.includes(status)) {
        return respond(req, 400, { success: false, error: "Valid enquiry ID and status are required" });
      }
      const { data, error } = await admin
        .from("urbanbuying_service_enquiries")
        .update({ status })
        .eq("id", id)
        .select("id,status")
        .maybeSingle();
      if (error) return respond(req, 500, { success: false, error: "Could not update service enquiry" });
      if (!data) return respond(req, 404, { success: false, error: "Service enquiry not found" });
      return respond(req, 200, { success: true, enquiry: data });
    }

    return respond(req, 400, { success: false, error: "Unsupported action" });
  } catch {
    return respond(req, 400, { success: false, error: "Invalid request body" });
  }
});
