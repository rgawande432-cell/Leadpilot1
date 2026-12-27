import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../../supabase/migrations/20261218120000_unicode_buyer_request_matching.sql", import.meta.url), "utf8");
const matcher = readFileSync(new URL("../../supabase/migrations/20261218141551_urbanleads_pending_buyer_request_matcher.sql", import.meta.url), "utf8");
const endpoint = readFileSync(new URL("../../supabase/functions/buyer-request/index.ts", import.meta.url), "utf8");
const portal = readFileSync(new URL("../../buyer-request.html", import.meta.url), "utf8");

test("unmatched consented buyer requests are retained and return a stable request ID", () => {
  const start = migration.indexOf("if v_count = 0 then");
  const end = migration.indexOf("end if;", start);
  const noMatch = migration.slice(start, end);
  assert.ok(noMatch.includes("update public.urbanleads_buyer_requests"));
  assert.ok(noMatch.includes("matched_business_count = 0"));
  assert.ok(noMatch.includes("'request_id', v_request_id"));
  assert.ok(noMatch.includes("'pending_match', true"));
  assert.ok(noMatch.includes("'duplicate', false"));
  assert.ok(!noMatch.includes("delete from public.urbanleads_buyer_requests"));
});

test("request insert precedes no-match branch and preserves the same request ID", () => {
  const insertAt = migration.indexOf("insert into public.urbanleads_buyer_requests(");
  const returningAt = migration.indexOf("returning id into v_request_id", insertAt);
  const noMatchAt = migration.indexOf("if v_count = 0 then");
  assert.ok(insertAt >= 0 && returningAt > insertAt && noMatchAt > returningAt);
  assert.ok(migration.includes("where id = v_request_id;"));
});

test("pending matcher retries only consented requests and opted-in public businesses", () => {
  const normalized = matcher.toLowerCase();
  assert.ok(normalized.includes("where r.consent_at is not null"));
  assert.ok(normalized.includes("r.consent_text is not null"));
  assert.ok(normalized.includes("r.matched_business_count < 5"));
  assert.ok(normalized.includes("where b.public_listing_enabled = true and b.buyer_requests_enabled = true"));
  assert.ok(normalized.includes("m.request_id = v_request.id and m.business_id = b.id"));
  assert.ok(normalized.includes("exit when v_added >= 5"));
});

test("pending matcher is scheduled and service-role-only", () => {
  const normalized = matcher.toLowerCase();
  assert.ok(normalized.includes("revoke execute on function public.match_pending_urbanleads_buyer_requests(integer) from public, anon, authenticated"));
  assert.ok(normalized.includes("grant execute on function public.match_pending_urbanleads_buyer_requests(integer) to service_role"));
  assert.ok(matcher.toLowerCase().includes("urbanleads-match-pending-buyer-requests"));
});

test("existing direct buyer intake validates consent before submission RPC", () => {
  const guard = endpoint.indexOf("if (!hasExplicitBuyerRequestConsent(payload.consent))");
  const rpc = endpoint.indexOf('db.rpc("submit_urbanleads_buyer_request"');
  assert.ok(guard >= 0 && rpc > guard);
  assert.ok(!endpoint.includes("consume_urbanleads_buyer_request_otp_proof"));
});

test("buyer portal retains the existing direct submission flow", () => {
  assert.ok(portal.includes("/functions/v1/buyer-request"));
  assert.ok(portal.includes("JSON.stringify(payload)"));
  assert.ok(portal.includes("getElementById('consent').checked"));
  assert.ok(!portal.includes("operation:'start'"));
  assert.ok(!portal.includes("operation:'verify'"));
  assert.ok(!portal.includes("operation:'submit'"));
});
