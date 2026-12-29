import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../../supabase/migrations/20261218120000_unicode_buyer_request_matching.sql", import.meta.url), "utf8");
const matcher = readFileSync(new URL("../../supabase/migrations/20261218141551_urbanleads_pending_buyer_request_matcher.sql", import.meta.url), "utf8");
const endpoint = readFileSync(new URL("../../supabase/functions/buyer-request/index.ts", import.meta.url), "utf8");
const portal = readFileSync(new URL("../../buyer-request.html", import.meta.url), "utf8");

test("unmatched consented buyer requests are retained and return a stable request ID", () => {
  const noMatch = migration.match(/if v_count = 0 then([\s\S]*?)end if;/i)?.[1] ?? "";
  assert.match(noMatch, /update public\.urbanleads_buyer_requests[\s\S]*?matched_business_count = 0/i);
  assert.match(noMatch, /'request_id',\s*v_request_id/i);
  assert.match(noMatch, /'pending_match',\s*true/i);
  assert.match(noMatch, /'duplicate',\s*false/i);
  assert.doesNotMatch(noMatch, /delete\s+from\s+public\.urbanleads_buyer_requests/i);
});

test("request insert precedes the no-match branch and preserves the same request ID", () => {
  const insertAt = migration.indexOf("insert into public.urbanleads_buyer_requests(");
  const returningAt = migration.indexOf("returning id into v_request_id", insertAt);
  const noMatchAt = migration.indexOf("if v_count = 0 then");
  assert.ok(insertAt >= 0 && returningAt > insertAt && noMatchAt > returningAt);
  assert.match(migration, /where id = v_request_id;/i);
});

test("pending matcher retries only consented requests and opted-in public businesses", () => {
  assert.match(matcher, /where r\.consent_at is not null[\s\S]*?r\.consent_text is not null[\s\S]*?r\.created_at >= now\(\) - interval '21 days'[\s\S]*?r\.matched_business_count < 5/i);
  assert.match(matcher, /b\.public_listing_enabled = true and b\.buyer_requests_enabled = true/i);
  assert.match(matcher, /not exists[\s\S]*?m\.request_id = v_request\.id and m\.business_id = b\.id/i);
  assert.match(matcher, /exit when v_added >= 5/i);
});

test("pending matcher is scheduled and service-role-only", () => {
  assert.match(matcher, /revoke execute on function public\.match_pending_urbanleads_buyer_requests\(integer\) from public, anon, authenticated/i);
  assert.match(matcher, /grant execute on function public\.match_pending_urbanleads_buyer_requests\(integer\) to service_role/i);
  assert.match(matcher, /cron\.schedule\('urbanleads-match-pending-buyer-requests','\*\/5 \* \* \* \*'/i);
});

test("buyer request endpoint validates explicit consent before database submission", () => {
  const guard = endpoint.indexOf("if (!hasExplicitBuyerRequestConsent(raw.consent))");
  const rpc = endpoint.indexOf('db.rpc("consume_urbanleads_buyer_request_otp_proof"');
  assert.ok(guard >= 0 && rpc > guard);
});

test("buyer portal requires consent and contact channel before submission", () => {
  assert.match(portal, /id="consent" type="checkbox" required/);
  assert.match(portal, /operation:'start'/);
  assert.match(portal, /operation:'verify'/);
  assert.match(portal, /operation:'submit'/);
  assert.match(portal, /document\.getElementById\('consent'\)\.checked/);
  assert.match(portal, /document\.getElementById\('phone'\)\.value\.trim\(\)/);
  assert.match(portal, /document\.getElementById\('email'\)\.value\.trim\(\)/);
});
