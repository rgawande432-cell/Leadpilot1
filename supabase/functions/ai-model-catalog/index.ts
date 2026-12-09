import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const respond = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return respond(405, { success: false, error: "POST required" });

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return respond(500, { success: false, error: "Server configuration missing" });

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return respond(401, { success: false, error: "Sign-in required" });

  const userClient = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return respond(401, { success: false, error: "Valid sign-in required" });

  let body: Record<string, unknown>;
  try { body = await req.json(); }
  catch { return respond(400, { success: false, error: "Invalid JSON" }); }

  const businessId = String(body.business_id || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(businessId)) return respond(400, { success: false, error: "Valid business_id required" });

  const admin = createClient(url, serviceKey);
  const { data: business, error: businessError } = await admin
    .from("businesses").select("id, owner_user_id").eq("id", businessId).maybeSingle();
  if (businessError) return respond(500, { success: false, error: "Could not verify business access" });
  if (!business || business.owner_user_id !== user.id) return respond(403, { success: false, error: "Business access denied" });

  const [providers, models] = await Promise.all([
    admin.from("urbanleads_ai_model_providers")
      .select("id, display_name, provider_type, website_url, lifecycle_status")
      .order("display_name"),
    admin.from("urbanleads_ai_models")
      .select("id, provider_id, display_name, model_identifier, task_type, license_name, model_card_url, deployment_mode, lifecycle_status, execution_enabled, requires_owner_runtime, paid_api_required, notes")
      .order("display_name"),
  ]);
  if (providers.error || models.error) return respond(500, { success: false, error: "Model catalogue is unavailable" });

  return respond(200, {
    success: true,
    business_id: businessId,
    generated_at: new Date().toISOString(),
    providers: providers.data || [],
    models: models.data || [],
    execution_available: (models.data || []).some((model: any) => model.execution_enabled === true && model.lifecycle_status === "available"),
    note: "Catalogue metadata only. No model is executable until a compatible owner-controlled local or self-hosted runtime is configured and validated.",
  });
});
