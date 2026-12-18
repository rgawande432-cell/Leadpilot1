import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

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
const respond = (req: Request, status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: corsHeaders(req.headers.get("Origin")) });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req.headers.get("Origin")) });
  if (req.method !== "POST") return respond(req, 405, { success: false, error: "POST required" });

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return respond(req, 500, { success: false, error: "Server configuration missing" });

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return respond(req, 401, { success: false, error: "Sign-in required" });

  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return respond(req, 401, { success: false, error: "Valid sign-in required" });

  let body: unknown;
  try { body = await req.json(); }
  catch { return respond(req, 400, { success: false, error: "Invalid JSON" }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return respond(req, 400, { success: false, error: "JSON object required" });
  }

  const businessId = String((body as Record<string, unknown>).business_id || "").trim();
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(businessId)) {
    return respond(req, 400, { success: false, error: "Valid business_id required" });
  }

  const admin = createClient(url, serviceKey);
  const { data: business, error: businessError } = await admin
    .from("businesses").select("id, owner_user_id").eq("id", businessId).maybeSingle();
  if (businessError) return respond(req, 500, { success: false, error: "Could not verify business access" });
  if (!business || business.owner_user_id !== user.id) return respond(req, 403, { success: false, error: "Business access denied" });

  const [providers, models] = await Promise.all([
    admin.from("urbanleads_ai_model_providers")
      .select("id, display_name, provider_type, website_url, lifecycle_status")
      .order("display_name"),
    admin.from("urbanleads_ai_models")
      .select("id, provider_id, display_name, model_identifier, task_type, license_name, model_card_url, deployment_mode, lifecycle_status, execution_enabled, requires_owner_runtime, paid_api_required, notes")
      .order("display_name"),
  ]);
  if (providers.error || models.error) return respond(req, 500, { success: false, error: "Model catalogue is unavailable" });

  return respond(req, 200, {
    success: true,
    business_id: businessId,
    generated_at: new Date().toISOString(),
    providers: providers.data || [],
    models: models.data || [],
    execution_available: (models.data || []).some((model: any) => model.execution_enabled === true && model.lifecycle_status === "available"),
    note: "Catalogue metadata only. No model is executable until a compatible owner-controlled local or self-hosted runtime is configured and validated.",
  });
});
