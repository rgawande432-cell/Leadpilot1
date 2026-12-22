import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../../supabase/migrations/20261218120000_unicode_buyer_request_matching.sql", import.meta.url), "utf8");
const matcher = readFileSync(new URL("../../supabase/migrations/20261218141551_urbanleads_pending_buyer_request_matcher.sql", import.meta.url), "utf8");
const endpoint = readFileSync(new URL("../../supabase/functions/buyer-request/index.ts", import.meta.url), "utf8");
const portal = readFileSync(new URL("../../buyer-request.html", import.meta.url), "utf8");
const dashboard = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const engine = readFileSync(new URL("../../supabase/migrations/20261202130000_urbanleads_opt_in_buyer_request_engine.sql", import.meta.url), "utf8");

test("unmatched consented buyer requests are retained for later matching", () => {
  assert.match(migration, /if v_count = 0 then[\s\S]*?update public\.urbanleads_buyer_requests[\s\S]*?matched_business_count = 0[\s\S]*?request_id', v_request_id[\s\S]*?pending_match', true[\s\S]*?end if;/i);
  assert.doesNotMatch(migration, /delete\s+from\s+public\.urbanleads_buyer_requests/i);
});

test("background matcher only considers consented requests and opted-in public businesses", () => {
  assert.match(matcher, /where r\.consent_at is not null[\s\S]*?r\.consent_text is not null[\s\S]*?r\.matched_business_count < 5/i);
  assert.match(matcher, /b\.public_listing_enabled = true and b\.buyer_requests_enabled = true/i);
  assert.match(matcher, /not exists[\s\S]*?m\.request_id = v_request\.id and m\.business_id = b\.id/i);
  assert.match(matcher, /exit when v_added >= 5/i);
});

test("pending matcher is scheduled and inaccessible to public roles", () => {
  assert.match(matcher, /revoke execute on function public\.match_pending_urbanleads_buyer_requests\(integer\) from public, anon, authenticated/i);
  assert.match(matcher, /grant execute on function public\.match_pending_urbanleads_buyer_requests\(integer\) to service_role/i);
  assert.match(matcher, /cron\.schedule\('urbanleads-match-pending-buyer-requests','\*\/5 \* \* \* \*'/i);
});

test("buyer request endpoint validates explicit consent before calling the database RPC", () => {
  const guard = endpoint.indexOf("hasExplicitBuyerRequestConsent(payload.consent)");
  const rpc = endpoint.indexOf('db.rpc("submit_urbanleads_buyer_request"');
  assert.ok(guard >= 0 && rpc > guard);
  assert.match(endpoint, /hasExplicitBuyerRequestConsent\(payload\.consent\)/);
  assert.match(endpoint, /consent_at: new Date\(\)\.toISOString\(\)/);
});

test("public buyer portal requires consent and contact channel before submission", () => {
  assert.match(portal, /id="consent" type="checkbox" required/);
  assert.match(portal, /if\(!phone&&!email\)/);
  assert.match(portal, /consent:true/);
  assert.match(portal, /pending_match===true/);
});


test("follow-up dashboard reads and mutations stay scoped to the active business", () => {
  assert.match(dashboard, /from\('leadpilot_followups'\)\.select\([\s\S]*?\.eq\('business_id',biz\.id\)/);
  assert.match(dashboard, /from\('leadpilot_followups'\)\.update\([\s\S]*?\.eq\('id',b\.dataset\.fdone\)\.eq\('business_id',biz\.id\)/);
  assert.match(dashboard, /from\('leadpilot_followups'\)\.delete\(\)\.eq\('id',b\.dataset\.fdel\)\.eq\('business_id',biz\.id\)/);
  assert.match(dashboard, /from\('leadpilot_followups'\)\.insert\(\{business_id:biz\.id/);
});

test("buyer matcher serializes request work and database constraints prevent duplicate request-business pairs", () => {
  assert.match(matcher, /for update skip locked/i);
  assert.match(matcher, /pg_advisory_xact_lock\(hashtextextended\(v_request\.id::text, 1\)\)/i);
  assert.match(engine, /unique \(request_id, business_id\)/i);
  assert.match(engine, /unique \(lead_id\)/i);
});
