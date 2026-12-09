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
  const client = endpoint.indexOf('createClient(supabaseUrl, serviceKey');
  const rpc = endpoint.indexOf('db.rpc("submit_urbanleads_buyer_request"');
  assert.ok(consent >= 0 && validation > consent && client > validation && rpc > client);
  assert.match(endpoint, /contact_hash:\s*contactHash/);
  assert.match(endpoint, /dedupe_key:\s*dedupeKey/);
  assert.match(endpoint, /consent_at:\s*new Date\(\)\.toISOString\(\)/);
});

test("database RPC is service-role-only and independently validates request identity", () => {
  assert.match(migration, /create or replace function public\.submit_urbanleads_buyer_request\(p_payload jsonb\)/i);
  assert.match(migration, /security invoker/i);
  assert.match(migration, /v_contact_hash !~ '\^\[0-9a-f\]\{64\}\$'/);
  assert.match(migration, /v_dedupe_key !~ '\^\[0-9a-f\]\{64\}\$'/);
  assert.match(migration, /revoke all on function public\.submit_urbanleads_buyer_request\(jsonb\) from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.submit_urbanleads_buyer_request\(jsonb\) to service_role/i);
});

test("database matching only routes requests to public, opted-in businesses and caps recipients", () => {
  assert.match(migration, /b\.public_listing_enabled = true/);
  assert.match(migration, /b\.buyer_requests_enabled = true/);
  assert.match(migration, /public\.urbanleads_location_matches\(v_location, b\.location\)/);
  assert.match(migration, /if v_category_hits >= v_min_category_hits then/i);
  assert.match(migration, /exit when v_count >= 5/i);
  assert.match(migration, /if v_count = 0 then\s+delete from public\.urbanleads_buyer_requests/i);
});

test("each accepted business match creates CRM lead, owner notification and linked follow-up", () => {
  assert.match(migration, /insert into public\.leads\([\s\S]*?customer_location, intent_summary\)/i);
  assert.match(migration, /insert into public\.urbanleads_buyer_request_matches\(request_id,business_id,lead_id,match_score\)/i);
  assert.match(migration, /insert into public\.leadpilot_followups\([\s\S]*?business_id, lead_id, lead_reference, due_at, note/i);
  assert.match(migration, /UrbanLeads Buyer Request/);
  assert.match(migration, /consent_at, v_consent_text, v_location/);
  // Notification creation is trigger-driven; the public intake integration test
  // verifies the trigger creates exactly one owner-scoped new_enquiry notification.
  assert.match(crm, /leadpilot_notifications/);
});

test("CRM reads and lead mutations remain scoped to the selected business", () => {
  const leadRead = crm.indexOf("db.from('leads').select(");
  assert.ok(leadRead >= 0);
  assert.match(crm.slice(leadRead, leadRead + 600), /\.eq\('business_id',biz\.id\)/);
  assert.match(crm, /\.eq\('id',id\)\.eq\('business_id',biz\.id\)/);
  assert.match(crm, /Load 10 more enquiries/);
});
