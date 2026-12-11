import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const respond = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: cors });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return respond(405, { success: false, error: "POST required" });

  try {
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) {
      return respond(401, { success: false, error: "Authentication required" });
    }
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) return respond(500, { success: false, error: "Server configuration unavailable" });

    const token = authorization.slice(7);
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return respond(401, { success: false, error: "Invalid session" });

    const { data: adminRow, error: adminError } = await admin
      .from("urbanbuying_service_admins")
      .select("user_id")
      .eq("user_id", authData.user.id)
      .maybeSingle();
    if (adminError) return respond(500, { success: false, error: "Admin permission check failed" });
    if (!adminRow) return respond(403, { success: false, error: "Service administration is not enabled for this account" });

    const body = await req.json();
    const action = String(body.action || "");
    if (action === "list") {
      const { data, error } = await admin
        .from("urbanbuying_service_enquiries")
        .select("id,requester_user_id,business_id,business_name,service,target_location,indicative_budget,goal,status,created_at")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) return respond(500, { success: false, error: "Could not load service enquiries" });
      return respond(200, { success: true, enquiries: data || [] });
    }

    if (action === "update") {
      const id = String(body.id || "");
      const status = String(body.status || "");
      const allowed = ["submitted", "reviewing", "contacted", "in_progress", "completed", "closed"];
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !allowed.includes(status)) {
        return respond(400, { success: false, error: "Valid enquiry ID and status are required" });
      }
      const { data, error } = await admin
        .from("urbanbuying_service_enquiries")
        .update({ status })
        .eq("id", id)
        .select("id,status")
        .maybeSingle();
      if (error) return respond(500, { success: false, error: "Could not update service enquiry" });
      if (!data) return respond(404, { success: false, error: "Service enquiry not found" });
      return respond(200, { success: true, enquiry: data });
    }

    return respond(400, { success: false, error: "Unsupported action" });
  } catch {
    return respond(400, { success: false, error: "Invalid request body" });
  }
});
