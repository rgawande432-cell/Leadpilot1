import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigins = new Set(["https://urbanbuying.com", "https://www.urbanbuying.com"]);
const corsHeaders = (origin: string | null) => ({
  ...(origin && allowedOrigins.has(origin) ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" } : {}),
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Expose-Headers": "Retry-After",
  "Content-Type": "application/json",
});
const respond = (req: Request, status: number, body: unknown, extraHeaders: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(req.headers.get("Origin")), ...extraHeaders } });

const PAGE_SIZE = 1000;
const MAX_AUDIT_ROWS = 10000;

async function readAllPages(loadPage: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: any }>) {
  const rows: any[] = [];
  for (let offset = 0; offset <= MAX_AUDIT_ROWS; offset += PAGE_SIZE) {
    const { data, error } = await loadPage(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error("BUSINESS_AUDIT_QUERY_FAILED");
    const page = data ?? [];
    if (offset === MAX_AUDIT_ROWS && page.length) throw new Error("AGENT_AUDIT_ROW_LIMIT_EXCEEDED");
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
  throw new Error("AGENT_AUDIT_ROW_LIMIT_EXCEEDED");
}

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

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return respond(req, 400, { success: false, error: "Invalid JSON" });
  }

  const businessId = String(body.business_id || "").trim();
  const agentId = String(body.agent_id || "").trim();
  const action = String(body.action || "run").trim();
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(businessId)) return respond(req, 400, { success: false, error: "Valid business_id required" });
  if (action !== "run" && action !== "history") return respond(req, 400, { success: false, error: "Unsupported action" });
  if (action === "run" && agentId !== "lead_quality_audit") return respond(req, 400, { success: false, error: "This agent is not enabled for execution yet" });

  const admin = createClient(url, serviceKey);
  const { data: business, error: businessError } = await admin
    .from("businesses").select("id, owner_user_id").eq("id", businessId).maybeSingle();
  if (businessError) return respond(req, 500, { success: false, error: "Could not verify business access" });
  if (!business || business.owner_user_id !== user.id) return respond(req, 403, { success: false, error: "Business access denied" });

  if (action === "history") {
    const { data: runs, error: historyError } = await admin
      .from("urbanleads_ai_agent_runs")
      .select("id, agent_id, status, error_code, created_at, started_at, completed_at")
      .eq("business_id", businessId)
      .order("created_at", { ascending: false })
      .limit(20);
    if (historyError) return respond(req, 500, { success: false, error: "Could not load agent run history" });
    const runIds = (runs || []).map((row) => row.id);
    let events: Array<{ run_id: string; event_type: string; created_at: string }> = [];
    if (runIds.length) {
      const { data, error } = await admin
        .from("urbanleads_ai_agent_run_events")
        .select("run_id, event_type, created_at")
        .in("run_id", runIds)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) return respond(req, 500, { success: false, error: "Could not load agent run events" });
      events = data || [];
    }
    return respond(req, 200, { success: true, action: "history", runs: runs || [], events });
  }

  // Bound owner-triggered audit execution to prevent accidental or abusive run creation.
  const runWindowStart = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count: recentRunCount, error: runLimitError } = await admin
    .from("urbanleads_ai_agent_runs")
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId)
    .eq("requested_by", user.id)
    .gte("created_at", runWindowStart);
  // Serialize the quota check and run creation for a requester/business pair.
  // A database-side atomic quota is still needed to eliminate concurrent-request races.
  if (runLimitError) return respond(req, 500, { success: false, error: "Could not verify agent execution limit" });
  if ((recentRunCount ?? 0) >= 10) {
    return respond(req, 429, { success: false, error: "Agent run limit reached. Please try again later.", retry_after: "1 hour" }, { "Retry-After": "3600" });
  }

  const { data: agent, error: agentError } = await admin
    .from("urbanleads_ai_agents").select("id, lifecycle_status, execution_mode").eq("id", agentId).maybeSingle();
  if (agentError || !agent || agent.lifecycle_status !== "available" || agent.execution_mode !== "read_only") {
    return respond(req, 409, { success: false, error: "Agent is not available" });
  }

  const { data: run, error: runError } = await admin
    .from("urbanleads_ai_agent_runs")
    .insert({ agent_id: agentId, business_id: businessId, requested_by: user.id, status: "running", input: {}, started_at: new Date().toISOString() })
    .select("id").single();
  if (runError || !run) return respond(req, 500, { success: false, error: "Could not create agent run" });

  const event = async (event_type: string, detail: Record<string, unknown> = {}) => {
    const { error } = await admin.from("urbanleads_ai_agent_run_events").insert({ run_id: run.id, event_type, detail });
    if (error) throw error;
  };

  try {
    await event("accepted");
    await event("started");
    const [leads, buyerRequestLeads, buyerRequestMatches, signals, prospects, discoveryRuns, discoveryJobs, sourceHealth, agentRuns] = await Promise.all([
      admin.from("leads").select("id", { count: "exact", head: true }).eq("business_id", businessId),
      admin.from("leads").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("source", "UrbanLeads Buyer Request"),
      admin.from("urbanleads_buyer_request_matches").select("lead_id", { count: "exact", head: true }).eq("business_id", businessId),
      admin.from("ai_discovery_signals").select("id", { count: "exact", head: true }).eq("business_id", businessId),
      admin.from("leadpilot_public_prospects").select("id", { count: "exact", head: true }).eq("business_id", businessId),
      admin.from("ai_discovery_runs").select("id, status, source_name, signals_found, leads_created, error_summary, created_at, completed_at").eq("business_id", businessId).order("created_at", { ascending: false }).limit(5),
      admin.from("ai_discovery_jobs").select("id, status, metadata, created_at, completed_at").eq("business_id", businessId).order("created_at", { ascending: false }).limit(5),
      admin.from("ai_discovery_source_health").select("source_key, status, last_checked_at, last_success_at, consecutive_failures", { count: "exact" }).eq("business_id", businessId).order("last_checked_at", { ascending: false }).limit(20),
      admin.from("urbanleads_ai_agent_runs").select("id, agent_id, status, error_code, created_at, started_at, completed_at").eq("business_id", businessId).order("created_at", { ascending: false }).limit(10),
    ]);
    const queryErrors = [leads.error, buyerRequestLeads.error, buyerRequestMatches.error, signals.error, prospects.error, discoveryRuns.error, discoveryJobs.error, sourceHealth.error, agentRuns.error].filter(Boolean);
    if (queryErrors.length) throw new Error("BUSINESS_AUDIT_QUERY_FAILED");
    const [buyerRequestLeadRows, buyerRequestMatchRows] = await Promise.all([
      readAllPages((from, to) => admin.from("leads").select("id")
        .eq("business_id", businessId).eq("source", "UrbanLeads Buyer Request")
        .order("id", { ascending: true }).range(from, to)),
      readAllPages((from, to) => admin.from("urbanleads_buyer_request_matches").select("lead_id")
        .eq("business_id", businessId).order("lead_id", { ascending: true }).range(from, to)),
    ]);
    const buyerRequestLeadIds = buyerRequestLeadRows.map((row) => row.id);
    const buyerRequestMatchLeadIds = new Set(buyerRequestMatchRows.map((row) => row.lead_id));
    const buyerRequestLeadIdsSet = new Set(buyerRequestLeadIds);
    const buyerRequestLeadsMissingMatch = buyerRequestLeadIds.filter((id) => !buyerRequestMatchLeadIds.has(id)).length;
    const buyerRequestMatchesMissingLead = [...buyerRequestMatchLeadIds].filter((id) => !buyerRequestLeadIdsSet.has(id)).length;
    const buyerRequestFollowupLeadIds = new Set<string>();
    for (let index = 0; index < buyerRequestLeadIds.length; index += 500) {
      const batch = buyerRequestLeadIds.slice(index, index + 500);
      let followups: any[];
      try {
        followups = await readAllPages((from, to) => admin.from("leadpilot_followups")
          .select("lead_id").eq("business_id", businessId).in("lead_id", batch)
          .order("lead_id", { ascending: true }).range(from, to));
      } catch {
        throw new Error("BUYER_REQUEST_FOLLOWUP_AUDIT_FAILED");
      }
      for (const row of followups) buyerRequestFollowupLeadIds.add(row.lead_id);
    }
    const buyerRequestFollowupCount = buyerRequestFollowupLeadIds.size;

    const output = {
      audit_type: "read_only_lead_quality_snapshot",
      generated_at: new Date().toISOString(),
      business_id: businessId,
      counts: {
        crm_leads: leads.count ?? 0,
        consented_buyer_request_leads: buyerRequestLeads.count ?? buyerRequestLeadIds.length,
        buyer_request_leads_with_followup: buyerRequestFollowupCount,
        buyer_request_leads_missing_followup: Math.max(0, buyerRequestLeadIds.length - buyerRequestFollowupCount),
        // Count distinct matched CRM lead IDs; raw match rows can contain duplicates.
        buyer_request_matches: buyerRequestMatchLeadIds.size,
        buyer_request_leads_missing_match: buyerRequestLeadsMissingMatch,
        buyer_request_matches_missing_crm_lead: buyerRequestMatchesMissingLead,
        discovery_signals: signals.count ?? 0,
        research_prospects: prospects.count ?? 0,
        source_health_records: sourceHealth.count ?? 0,
      },
      latest_discovery_run: discoveryRuns.data?.[0] ?? null,
      recent_discovery_runs: (discoveryRuns.data ?? []).map((row) => ({ id: row.id, status: row.status, source_name: row.source_name, signals_found: row.signals_found, leads_created: row.leads_created, error_summary: row.error_summary, created_at: row.created_at, completed_at: row.completed_at })),
      recent_discovery_funnels: (discoveryJobs.data ?? []).map((row) => {
        const report = row.metadata && typeof row.metadata === "object" && row.metadata.report && typeof row.metadata.report === "object" ? row.metadata.report : {};
        const numeric = (key: string) => typeof report[key] === "number" && Number.isFinite(report[key]) ? report[key] : null;
        const rejectionReasons = report.qualification_rejection_reasons && typeof report.qualification_rejection_reasons === "object" && !Array.isArray(report.qualification_rejection_reasons) ? Object.fromEntries(Object.entries(report.qualification_rejection_reasons).filter(([key, value]) => /^[a-z0-9_]{1,64}$/i.test(key) && typeof value === "number" && Number.isFinite(value) && value >= 0)) : {};
        return { id: row.id, status: row.status, created_at: row.created_at, provider_results_returned: numeric("provider_results_returned"), approved_public_post_urls: numeric("approved_public_post_urls"), rejected_non_post_results: numeric("rejected_non_post_results"), public_customer_posts: numeric("public_customer_posts"), qualification_rejected_candidates: numeric("qualification_rejected_candidates"), qualification_rejection_reasons: rejectionReasons, qualified_candidates: numeric("qualified_candidates"), qualified_signals_upserted: numeric("qualified_signals_upserted"), new_qualified_signals: numeric("new_qualified_signals"), prospect_records_created: numeric("prospect_records_created"), crm_leads_created: numeric("crm_leads_created"), explicit_intent_candidates: numeric("explicit_intent_candidates"), question_candidates: numeric("question_candidates"), external_search_status: typeof report.external_search_status === "string" ? report.external_search_status : null, lead_generation_status: typeof report.lead_generation_status === "string" ? report.lead_generation_status : null };
      }),
      source_health: (sourceHealth.data ?? []).map((row) => ({ source_key: row.source_key, status: row.status, last_checked_at: row.last_checked_at, last_success_at: row.last_success_at, consecutive_failures: row.consecutive_failures })),
      recent_agent_runs: (agentRuns.data ?? []).map((row) => ({ id: row.id, agent_id: row.agent_id, status: row.id === run.id ? "succeeded" : row.status, error_code: row.error_code, created_at: row.created_at, started_at: row.started_at, completed_at: row.id === run.id ? new Date().toISOString() : row.completed_at })),
      interpretation: "Counts describe stored records only. Discovery signals and research prospects are not verified CRM leads.",
    };

    const { error: finishError } = await admin.from("urbanleads_ai_agent_runs")
      .update({ status: "succeeded", output, completed_at: new Date().toISOString() }).eq("id", run.id);
    if (finishError) throw new Error("AGENT_RUN_FINALIZE_FAILED");
    await event("completed", { result_type: output.audit_type });
    return respond(req, 200, { success: true, run_id: run.id, agent_id: agentId, output });
  } catch (error) {
    const code = error instanceof Error && /^[A-Z_]{3,80}$/.test(error.message) ? error.message : "AGENT_EXECUTION_FAILED";
    await admin.from("urbanleads_ai_agent_runs")
      .update({ status: "failed", error_code: code, completed_at: new Date().toISOString() }).eq("id", run.id);
    await admin.from("urbanleads_ai_agent_run_events").insert({ run_id: run.id, event_type: "failed", detail: { error_code: code } });
    return respond(req, 500, { success: false, run_id: run.id, error: "Agent execution failed", error_code: code });
  }
});
