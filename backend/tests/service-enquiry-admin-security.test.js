import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const endpoint = readFileSync(new URL("../../supabase/functions/service-enquiry-admin/index.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../../supabase/migrations/20261211160000_urbanbuying_digital_service_enquiries.sql", import.meta.url), "utf8");

test("service enquiry admin endpoint authenticates bearer sessions before privileged access", () => {
  assert.ok(endpoint.indexOf('req.headers.get("Authorization")') < endpoint.indexOf('startsWith("Bearer ")'));
  assert.match(endpoint, /admin\\.auth\\.getUser\\(token\\)/);
  assert.ok(endpoint.indexOf("admin.auth.getUser(token)") < endpoint.indexOf('from("urbanbuying_service_admins")'));
});

test("service enquiry inbox is allowlist-gated and denies non-admin accounts", () => {
  assert.match(endpoint, /from\\("urbanbuying_service_admins"\\)/);
  assert.match(endpoint, /if \\(!adminRow\\).*403/s);
  assert.match(migration, /revoke all on public\\.urbanbuying_service_admins from public, anon, authenticated/i);
  assert.match(migration, /grant all on public\\.urbanbuying_service_admins to service_role/i);
});

test("admin list returns only operational enquiry fields and is bounded", () => {
  assert.match(endpoint, /select\\("id,requester_user_id,business_id,business_name,service,target_location,indicative_budget,goal,status,created_at"\\)/);
  assert.match(endpoint, /\\.limit\\(100\\)/);
  assert.equal(endpoint.includes('select("*")'), false);
});

test("admin status updates validate UUID and an explicit workflow status allowlist", () => {
  assert.match(endpoint, /\\[\\s*"submitted",\\s*"reviewing",\\s*"contacted",\\s*"in_progress",\\s*"completed",\\s*"closed"\\s*\\]/);
  assert.match(endpoint, /0-9a-f-.*36/);
  assert.match(endpoint, /\\.eq\\("id", id\\)/);
  assert.match(endpoint, /if \\(!data\\).*404/s);
});

test("business users can only read and submit their own service enquiries", () => {
  assert.match(migration, /requester_user_id = \\(select auth\\.uid\\(\\)\\)/);
  assert.match(migration, /for insert to authenticated[\\s\\S]*?with check/);
  assert.match(migration, /for select to authenticated[\\s\\S]*?using/);
  assert.match(migration, /revoke all on public\\.urbanbuying_service_enquiries from authenticated/i);
  assert.match(migration, /grant select, insert on public\\.urbanbuying_service_enquiries to authenticated/i);
});

test("admin endpoint rejects unsupported HTTP methods and handles preflight", () => {
  assert.match(endpoint, /req\\.method === "OPTIONS"/);
  assert.match(endpoint, /req\\.method !== "POST"/);
  assert.match(endpoint, /POST required/);
  assert.match(endpoint, /Access-Control-Allow-Methods": "POST, OPTIONS"/);
});

test("privileged database credentials remain server-side and database errors are not leaked", () => {
  assert.match(endpoint, /Deno\\.env\\.get\\("SUPABASE_SERVICE_ROLE_KEY"\\)/);
  assert.equal(endpoint.includes("console.log("), false);
  assert.equal(endpoint.includes("console.error("), false);
  assert.match(endpoint, /Admin permission check failed/);
  assert.match(endpoint, /Could not load service enquiries/);
  assert.match(endpoint, /Could not update service enquiry/);
  assert.doesNotMatch(endpoint, /respond\\(500, \\{[^}]*error\\.message/s);
});
