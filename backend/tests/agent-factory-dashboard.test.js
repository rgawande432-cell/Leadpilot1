import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const client = readFileSync(new URL("../../leadpilot/phase32-35/agent-factory.js", import.meta.url), "utf8");
const modelCatalog = readFileSync(new URL("../../supabase/functions/ai-model-catalog/index.ts", import.meta.url), "utf8");
const orchestrator = readFileSync(new URL("../../supabase/functions/ai-agent-orchestrator/index.ts", import.meta.url), "utf8");
const quotaMigration = readFileSync(new URL("../../supabase/migrations/20261211210000_urbanleads_agent_atomic_run_quota.sql", import.meta.url), "utf8");
const terminalMigration = readFileSync(new URL("../../supabase/migrations/20261211220000_urbanleads_agent_atomic_terminal_state.sql", import.meta.url), "utf8");
const buyerRequest = readFileSync(new URL("../../supabase/functions/buyer-request/index.ts", import.meta.url), "utf8");

test("dashboard exposes a business-scoped Agent Factory panel", () => {
  assert.ok(html.includes('id="agentFactoryPanel"'));
  assert.ok(html.includes('id="agentFactoryBusiness"'));
  assert.ok(html.includes('id="runLeadQualityAudit"'));
  assert.ok(html.includes('/leadpilot/phase32-35/agent-factory.js'));
});

test("Agent Factory client only invokes the implemented read-only audit", () => {
  assert.ok(client.includes('ai-agent-orchestrator'));
  assert.ok(client.includes('agent_id: "lead_quality_audit"'));
  assert.ok(client.includes('owner_user_id'));
  assert.ok(client.includes('No leads are created or modified') || html.includes('No leads are created or modified'));
  assert.ok(!client.includes("SUPABASE_SERVICE_ROLE_KEY"));
  assert.ok(!client.includes("OPENAI_API_KEY"));
});

test("Agent Factory client JavaScript parses", () => {
  assert.doesNotThrow(() => new Script(client, { filename: "agent-factory.js" }));
});

test("dashboard exposes a business-scoped Model Factory catalogue", () => {
  assert.ok(html.includes('id="modelFactoryHeading"'));
  assert.ok(html.includes('id="loadModelCatalog"'));
  assert.ok(html.includes('id="modelFactoryResults"'));
  assert.ok(client.includes('ai-model-catalog'));
  assert.ok(client.includes('renderModelCatalog'));
  assert.ok(!client.includes("SUPABASE_SERVICE_ROLE_KEY"));
});

test("Model Factory endpoint authenticates and checks business ownership before reading models", () => {
  assert.ok(modelCatalog.includes('auth.getUser()'));
  assert.ok(modelCatalog.includes('business.owner_user_id !== user.id'));
  assert.ok(modelCatalog.includes('urbanleads_ai_models'));
  assert.ok(modelCatalog.includes('execution_enabled'));
  assert.ok(!modelCatalog.includes('OPENAI_API_KEY'));
  assert.ok(!modelCatalog.includes('fetch("https://'));
});

test("Agent Factory exposes owner-scoped source health and recent discovery run diagnostics", () => {
  assert.ok(orchestrator.includes('business.owner_user_id !== user.id'));
  assert.ok(orchestrator.includes('recent_discovery_runs'));
  assert.ok(orchestrator.includes('source_health:'));
  assert.ok(orchestrator.includes('consecutive_failures'));
  assert.ok(client.includes('renderOperationalDiagnostics'));
  assert.ok(client.includes('Recent discovery runs'));
  assert.ok(client.includes('Source health'));
  assert.ok(client.includes('textContent'));
  assert.ok(!client.includes('source.notes'));
});


test("Agent Factory exposes numeric-only discovery funnel diagnostics from worker job reports", () => {
  assert.ok(orchestrator.includes('.from("ai_discovery_jobs")'));
  assert.ok(orchestrator.includes('row.metadata.report'));
  assert.ok(orchestrator.includes('recent_discovery_funnels'));
  assert.ok(orchestrator.includes('provider_results_returned'));
  assert.ok(orchestrator.includes('crm_leads_created: numeric("crm_leads_created")'));
  assert.ok(orchestrator.includes('source_health_persistence_error_count: numeric("source_health_persistence_error_count")'));
  assert.ok(client.includes('["source-health write warnings", funnel.source_health_persistence_error_count]'));
  assert.ok(orchestrator.includes('typeof report[key] === "number" && Number.isFinite(report[key])'));
  assert.ok(!orchestrator.includes('Number(report[key])'));
  assert.ok(client.includes('Latest discovery funnel'));
  assert.ok(client.includes('qualification_rejected_candidates'));
  assert.ok(client.includes('CRM leads'));
  assert.ok(!client.includes('funnel.metadata'));
});

test("Agent Factory returns and safely renders persisted execution history", () => {
  assert.ok(orchestrator.includes('urbanleads_ai_agent_runs'));
  assert.ok(orchestrator.includes('recent_agent_runs'));
  assert.ok(orchestrator.includes('.eq("business_id", businessId)'));
  assert.ok(orchestrator.includes('error_code'));
  assert.ok(client.includes('Agent Factory run history'));
  assert.ok(client.includes('Array.isArray(output.recent_agent_runs)'));
  assert.ok(client.includes('row.textContent = when'));
});

test("Lead Quality Audit distinguishes consent-based buyer-request leads from discovery signals", () => {
  assert.ok(orchestrator.includes('consented_buyer_request_leads'));
  assert.ok(orchestrator.includes('.eq("source", "UrbanLeads Buyer Request")'));
  assert.ok(orchestrator.includes('.eq("source", "UrbanLeads Buyer Request").not("consent_at", "is", null)'));
  assert.ok(orchestrator.includes('.eq("business_id", businessId).eq("source", "UrbanLeads Buyer Request").not("consent_at", "is", null)'));
  assert.ok(orchestrator.includes('urbanleads_buyer_request_matches'));
  assert.ok(orchestrator.includes('buyer_request_matches'));
  assert.ok(client.includes('Consent-based buyer-request leads'));
  assert.ok(client.includes('Buyer-request business matches'));
});


test("Agent Factory bounds audit execution through the atomic quota RPC and persists bounded event history", () => {
  assert.ok(orchestrator.includes('admin.rpc("urbanleads_create_agent_run_with_quota"'));
  assert.ok(orchestrator.includes("p_max_runs: 10"));
  assert.ok(orchestrator.includes("p_window_minutes: 60"));
  assert.ok(orchestrator.includes("if (quota.quota_exceeded)"));
  assert.ok(orchestrator.includes("respond(req, 429,"));
  assert.ok(orchestrator.includes(".limit(100)"));
  assert.ok(orchestrator.includes(".order(\"created_at\", { ascending: false })"));
});

test("Agent Factory workspace refresh handles connection errors and stale responses", () => {
  assert.ok(client.includes("let businessLoadSequence = 0"));
  assert.ok(client.includes("const requestSequence = ++businessLoadSequence"));
  assert.ok(client.includes("if (requestSequence !== businessLoadSequence) return"));
  assert.ok(client.includes("catch {"));
  assert.ok(client.includes("connection issue. Please retry."));
});

test("Model Factory endpoint restricts CORS to UrbanBuying and trusted project previews", () => {
  assert.ok(modelCatalog.includes('new Set(["https://urbanbuying.com", "https://www.urbanbuying.com"])'));
  assert.ok(modelCatalog.includes("allowedOrigins.has(origin)"));
  assert.ok(modelCatalog.includes("parsed.protocol === \"https:\" && parsed.origin === origin"));
  assert.ok(modelCatalog.includes("/^leadpilot1-[a-z0-9-]+-rgawande432-2767\\.vercel\\.app$/"));
  assert.ok(modelCatalog.includes('"Vary": "Origin"'));
  assert.equal(modelCatalog.includes('"Access-Control-Allow-Origin": "*"'), false);
});

test("Agent Factory CORS allows only trusted UrbanLeads preview hosts and production origins", () => {
  assert.ok(orchestrator.includes('new Set(["https://urbanbuying.com", "https://www.urbanbuying.com"])'));
  assert.ok(orchestrator.includes("parsed.protocol === \"https:\" && parsed.origin === origin"));
  assert.ok(orchestrator.includes("/^leadpilot1-[a-z0-9-]+-rgawande432-2767\\.vercel\\.app$/"));
  assert.ok(orchestrator.includes('"Vary": "Origin"'));
  assert.equal(orchestrator.includes('"Access-Control-Allow-Origin": "*"'), false);
});

test("Agent Factory rejects non-object JSON request bodies", () => {
  assert.ok(orchestrator.includes('typeof body !== "object" || Array.isArray(body)'));
  assert.ok(orchestrator.includes('error: "JSON object required"'));
});

test("Model Factory endpoint validates canonical business UUIDs and JSON object bodies", () => {
  assert.ok(modelCatalog.includes('/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(businessId)'));
  assert.ok(modelCatalog.includes('typeof body !== "object" || Array.isArray(body)'));
  assert.equal(modelCatalog.includes('/^[0-9a-f-]{36}$/i.test(businessId)'), false);
});

test("Agent Factory dashboard explains rate-limit retry timing to users", () => {
  assert.ok(client.includes('response.status === 429'));
  assert.ok(client.includes('response.headers.get("Retry-After")'));
  assert.ok(client.includes('"Agent run limit reached. Please try again in about "'));
});

test("Agent Factory CORS exposes Retry-After to browser clients", () => {
  assert.ok(orchestrator.includes('"Access-Control-Expose-Headers": "Retry-After"'));
});

test("Agent Factory rate-limit response includes a standard Retry-After header", () => {
  assert.ok(orchestrator.includes('{ "Retry-After": "3600" }'));
});

test("Agent Factory buyer-request match metric counts distinct lead IDs, not raw rows", () => {
  assert.ok(orchestrator.includes("buyer_request_matches: buyerRequestMatchLeadIds.size"));
  assert.ok(orchestrator.includes("new Set(buyerRequestMatchRows.map((row) => row.lead_id))"));
});

test("Agent Factory quota RPC locks the business row while validating ownership", () => {
  assert.ok(quotaMigration.includes("FROM public.businesses"));
  assert.match(quotaMigration, /WHERE id = p_business_id\s+FOR UPDATE/);
});

test("Agent Factory failure recovery cannot mask the original execution error", () => {
  assert.ok(orchestrator.includes("await Promise.allSettled(["));
  assert.ok(terminalMigration.includes("ELSE 'failed' END"));
  assert.ok(orchestrator.includes('error: "Agent execution failed"'));
  assert.ok(orchestrator.includes("Best-effort terminalization must not mask"));
});

test("Agent Factory terminal state and terminal event are committed atomically", () => {
  assert.ok(orchestrator.includes('admin.rpc("urbanleads_finalize_agent_run"'));
  assert.ok(orchestrator.includes('p_status: "succeeded"'));
  assert.ok(orchestrator.includes('p_status: "failed"'));
  assert.equal(orchestrator.includes('.update({ status: "succeeded"'), false);
  assert.equal(orchestrator.includes('.update({ status: "failed"'), false);
  assert.ok(terminalMigration.includes("WHERE id = p_run_id AND status = 'running'"));
  assert.ok(terminalMigration.includes("INSERT INTO public.urbanleads_ai_agent_run_events"));
  assert.ok(terminalMigration.includes("RETURN false"));
});

test("Agent Factory creates its accepted audit event in the quota transaction", () => {
  assert.ok(quotaMigration.includes("INSERT INTO public.urbanleads_ai_agent_run_events"));
  assert.ok(quotaMigration.includes("VALUES (v_run_id, 'accepted'"));
  assert.ok(orchestrator.includes('await event("started")'));
  assert.equal(orchestrator.includes('await event("accepted")'), false);
});

test("Agent Factory creates runs through the atomic database quota RPC", () => {
  assert.ok(orchestrator.includes('admin.rpc("urbanleads_create_agent_run_with_quota"'));
  assert.ok(orchestrator.includes("p_max_runs: 10"));
  assert.ok(orchestrator.includes("p_window_minutes: 60"));
  assert.ok(orchestrator.includes("if (quota.quota_exceeded)"));
  assert.equal(orchestrator.includes(".gte(\"created_at\", runWindowStart)"), false);
  assert.equal(orchestrator.includes('.from("urbanleads_ai_agent_runs")\n    .insert({ agent_id:'), false);
});

test("Agent Factory quota RPC binds each quota to its business and authenticated requester", () => {
  assert.ok(orchestrator.includes("p_business_id: businessId"));
  assert.ok(orchestrator.includes("p_requested_by: user.id"));
  assert.ok(orchestrator.includes("p_agent_id: agentId"));
});

test("Agent Factory exposes a read-only owner-verified run history action", () => {
  assert.ok(html.includes('id="loadAgentRunHistory"'));
  assert.ok(client.includes('action: "history"'));
  assert.ok(client.includes('Agent Factory run history · latest 20'));
  assert.ok(client.includes('History is read-only'));
  assert.ok(client.includes("events.sort((a, b) => Date.parse(a.created_at || \"\") - Date.parse(b.created_at || \"\"))"));
  assert.ok(client.includes(".map((event) => String(event.event_type || \"event\"))"));
  assert.ok(orchestrator.includes('action === "history"'));
  assert.ok(orchestrator.includes('.eq("business_id", businessId)'));
  assert.ok(orchestrator.includes('.in("run_id", runIds)'));
  assert.ok(orchestrator.includes('select("run_id, event_type, created_at")'));
  assert.ok(!orchestrator.includes('select("run_id, event_type, detail'));
});


test("Lead Quality Audit checks follow-up coverage for consent-based buyer-request leads", () => {
  assert.ok(orchestrator.includes('buyer_request_leads_with_followup'));
  assert.ok(orchestrator.includes('buyer_request_leads_missing_followup'));
  assert.ok(orchestrator.includes('.from("leadpilot_followups")'));
  assert.ok(orchestrator.includes('.in("lead_id", batch)'));
  assert.ok(orchestrator.includes('BUYER_REQUEST_FOLLOWUP_AUDIT_FAILED'));
  assert.ok(client.includes('Buyer-request leads with follow-up'));
  assert.ok(client.includes('Buyer-request leads missing follow-up'));
});

test("Lead Quality Audit reconciles buyer-request CRM leads against match records", () => {
  assert.ok(orchestrator.includes("buyer_request_leads_missing_match"));
  assert.ok(orchestrator.includes("buyer_request_matches_missing_crm_lead"));
  assert.ok(orchestrator.includes("buyerRequestMatchLeadIds"));
  assert.ok(orchestrator.includes("buyerRequestLeadIdsSet"));
  assert.ok(client.includes("Buyer-request leads missing match record"));
  assert.ok(client.includes("Match records without buyer-request CRM lead"));
});


test("Lead Quality Audit paginates buyer-request reconciliation and fails closed above the audit cap", () => {
  assert.ok(orchestrator.includes("const PAGE_SIZE = 1000"));
  assert.ok(orchestrator.includes("const MAX_AUDIT_ROWS = 10000"));
  assert.ok(orchestrator.includes("readAllPages"));
  assert.ok(orchestrator.includes("PromiseLike<{ data: any[] | null; error: any }>"));
  assert.ok(orchestrator.includes(".range(from, to)"));
  assert.ok(orchestrator.includes("AGENT_AUDIT_ROW_LIMIT_EXCEEDED"));
  assert.ok(orchestrator.includes('count: "exact", head: true'));
});


test("Lead Quality Audit exposes safe discovery drop-off and qualification rejection diagnostics", () => {
  assert.ok(orchestrator.includes('approved_public_post_urls: numeric("approved_public_post_urls")'));
  assert.ok(orchestrator.includes('rejected_non_post_results: numeric("rejected_non_post_results")'));
  assert.ok(orchestrator.includes('public_customer_posts: numeric("public_customer_posts")'));
  assert.ok(orchestrator.includes('qualification_rejection_reasons: rejectionReasons'));
  assert.ok(orchestrator.includes('typeof value === "number" && Number.isFinite(value) && value >= 0'));
  assert.ok(orchestrator.includes('external_search_status: typeof report.external_search_status === "string"'));
  assert.ok(client.includes("approved public-post URLs"));
  assert.ok(client.includes("non-post results filtered"));
  assert.ok(client.includes("Qualification rejection reasons:"));
  assert.ok(client.includes('detail.textContent ='));
  assert.ok(!client.includes("source.notes"));
});

test("Lead Quality Audit preserves unavailable count metrics instead of coercing them to zero", () => {
  assert.ok(orchestrator.includes("crm_leads: leads.count,"));
  assert.ok(orchestrator.includes("discovery_signals: signals.count,"));
  assert.ok(orchestrator.includes("research_prospects: prospects.count,"));
  assert.ok(orchestrator.includes("source_health_records: sourceHealth.count,"));
  assert.ok(client.includes('typeof value === "number" && Number.isFinite(value) ? String(value) : "Unavailable"'));
  assert.ok(client.includes('typeof source.consecutive_failures === "number" && Number.isFinite(source.consecutive_failures)'));
});

test("Agent Factory orchestrator validates canonical UUID business identifiers", () => {
  assert.ok(orchestrator.includes('/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(businessId)'));
  assert.equal(orchestrator.includes('/^[0-9a-f-]{36}$/i.test(businessId)'), false);
});

test("Agent Factory orchestrator restricts CORS to UrbanBuying production origins", () => {
  assert.ok(orchestrator.includes('new Set(["https://urbanbuying.com", "https://www.urbanbuying.com"])'));
  assert.ok(orchestrator.includes("allowedOrigins.has(origin)"));
  assert.equal(orchestrator.includes('"Access-Control-Allow-Origin": "*"'), false);
});


test("Buyer Request endpoint restricts CORS to production and trusted HTTPS previews", () => {
  assert.ok(buyerRequest.includes('new Set(["https://urbanbuying.com", "https://www.urbanbuying.com"])'));
  assert.ok(buyerRequest.includes("allowedOrigins.has(origin)"));
  assert.ok(buyerRequest.includes("leadpilot1-[a-z0-9-]+-rgawande432-2767"));
  assert.ok(buyerRequest.includes('parsed.protocol === "https:" && parsed.origin === origin'));
  assert.ok(buyerRequest.includes('"Vary": "Origin"'));
  assert.equal(buyerRequest.includes('"Access-Control-Allow-Origin": "*"'), false);
});

test("Buyer Request endpoint rejects malformed and non-object JSON before field access", () => {
  assert.ok(buyerRequest.includes("const body: unknown = await req.json()"));
  assert.ok(buyerRequest.includes('typeof body !== "object" || Array.isArray(body)'));
  assert.ok(buyerRequest.includes('error: "JSON object required"'));
  assert.ok(buyerRequest.includes("const payload = body as Record<string, unknown>"));
});
