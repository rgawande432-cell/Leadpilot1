import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const endpoint = read("../../supabase/functions/buyer-request/index.ts");
const migration = read("../../supabase/migrations/20261209100000_urbanleads_universal_buyer_qualification.sql");
const crm = read("../../index.html");

test("buyer request API contract reaches the privileged database RPC only after validation and consent", () => {
  const consent = endpoint.indexOf("hasExplicitBuyerRequestConsent(body.consent)");
  const validation = endpoint.indexOf("if (!hasMeaningfulBuyerCategory(category)");
  const client = endpoint.indexOf("createClient(supabaseUrl, serviceKey");
  const rpc = endpoint.indexOf('db.rpc("submit_urbanleads_buyer_request"');
  assert.ok(consent >= 0 && validation > consent && client > validation && rpc > client);
  assert.ok(endpoint.includes("contact_hash: contactHash"));
  assert.ok(endpoint.includes("dedupe_key: dedupeKey"));
  assert.ok(endpoint.includes("consent_at: new Date().toISOString()"));
});

test("database RPC is service-role-only and independently validates request identity", () => {
  assert.ok(migration.includes("create or replace function public.submit_urbanleads_buyer_request(p_payload jsonb)"));
  assert.ok(migration.includes("security invoker"));
  assert.ok(migration.includes("v_contact_hash !~ '^[0-9a-f]{64}$'"));
  assert.ok(migration.includes("v_dedupe_key !~ '^[0-9a-f]{64}$'"));
  assert.ok(migration.includes("revoke all on function public.submit_urbanleads_buyer_request(jsonb) from public, anon, authenticated"));
  assert.ok(migration.includes("grant execute on function public.submit_urbanleads_buyer_request(jsonb) to service_role"));
});

test("database matching only routes requests to public, opted-in businesses and caps recipients", () => {
  assert.ok(migration.includes("b.public_listing_enabled = true"));
  assert.ok(migration.includes("b.buyer_requests_enabled = true"));
  assert.ok(migration.includes("public.urbanleads_location_matches(v_location, b.location)"));
  assert.ok(migration.includes("if v_category_hits >= v_min_category_hits then"));
  assert.ok(migration.includes("exit when v_count >= 5"));
  assert.ok(migration.includes("if v_count = 0 then"));
  assert.ok(migration.includes("delete from public.urbanleads_buyer_requests where id = v_request_id"));
});

test("each accepted business match creates CRM lead, match record and linked follow-up", () => {
  const leadInsert = migration.indexOf("insert into public.leads(");
  const matchInsert = migration.indexOf("insert into public.urbanleads_buyer_request_matches(");
  const followupInsert = migration.indexOf("insert into public.leadpilot_followups(");
  assert.ok(leadInsert >= 0 && matchInsert > leadInsert && followupInsert > matchInsert);
  assert.ok(migration.includes("customer_location, intent_summary"));
  assert.ok(migration.includes("business_id, lead_id, lead_reference, due_at, note"));
  assert.ok(migration.includes("'UrbanLeads Buyer Request'"));
  assert.ok(migration.includes("v_consent_at, v_consent_text, v_location"));
  assert.ok(crm.includes("leadpilot_notifications"));
});

test("CRM reads and lead mutations remain scoped to the selected business", () => {
  const leadRead = crm.indexOf("db.from('leads').select(");
  assert.ok(leadRead >= 0);
  assert.ok(crm.slice(leadRead, leadRead + 600).includes(".eq('business_id',biz.id)"));
  assert.ok(crm.includes(".eq('id',id).eq('business_id',biz.id)"));
  assert.ok(crm.includes("Load 10 more enquiries"));
});
