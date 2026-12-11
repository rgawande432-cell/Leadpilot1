import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const endpoint = readFileSync(new URL("../../supabase/functions/service-enquiry-admin/index.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../../supabase/migrations/20261211160000_urbanbuying_digital_service_enquiries.sql", import.meta.url), "utf8");

test("service enquiry admin endpoint authenticates bearer sessions before privileged access", () => {
  assert.ok(endpoint.includes('req.headers.get("Authorization")'));
  assert.ok(endpoint.includes('startsWith("Bearer ")'));
  assert.ok(endpoint.includes("admin.auth.getUser(token)"));
  assert.ok(endpoint.indexOf("admin.auth.getUser(token)") < endpoint.indexOf('from("urbanbuying_service_admins")'));
});

test("service enquiry inbox is allowlist-gated and denies non-admin accounts", () => {
  assert.ok(endpoint.includes('from("urbanbuying_service_admins")'));
  assert.ok(endpoint.includes("if (!adminRow)"));
  assert.ok(endpoint.includes("403"));
  assert.ok(migration.includes("revoke all on public.urbanbuying_service_admins from public, anon, authenticated"));
  assert.ok(migration.includes("grant all on public.urbanbuying_service_admins to service_role"));
});

test("admin list returns only operational enquiry fields and is bounded", () => {
  assert.ok(endpoint.includes('select("id,requester_user_id,business_id,business_name,service,target_location,indicative_budget,goal,status,created_at")'));
  assert.ok(endpoint.includes(".limit(100)"));
  assert.equal(endpoint.includes('select("*")'), false);
});

const dashboard = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

test("admin inbox status updates recover from network errors and always re-enable controls", () => {
  const start = dashboard.indexOf("save.addEventListener('click',async()=>{", dashboard.indexOf("async function loadMarketingAdminInbox"));
  const end = dashboard.indexOf("controls.append(select,save,feedback)", start);
  const handler = dashboard.slice(start, end);
  assert.ok(handler.includes("try{"));
  assert.ok(handler.includes("catch{"));
  assert.ok(handler.includes("finally{"));
  assert.ok(handler.includes("save.disabled=false;"));
  assert.ok(handler.includes("item.status=updated.data.enquiry?.status||select.value"));
});

test("admin status updates validate UUID and an explicit workflow status allowlist", () => {
  for (const status of ['"submitted"', '"reviewing"', '"contacted"', '"in_progress"', '"completed"', '"closed"']) {
    assert.ok(endpoint.includes(status));
  }
  assert.ok(endpoint.includes('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)'));
  assert.ok(endpoint.includes('.eq("id", id)'));
  assert.ok(endpoint.includes("if (!data)"));
  assert.ok(endpoint.includes("404"));
});

test("business users can only read and submit their own service enquiries", () => {
  assert.ok(migration.includes("requester_user_id = (select auth.uid())"));
  assert.ok(migration.includes("for insert to authenticated"));
  assert.ok(migration.includes("with check"));
  assert.ok(migration.includes("for select to authenticated"));
  assert.ok(migration.includes("using"));
  assert.ok(migration.includes("revoke all on public.urbanbuying_service_enquiries from authenticated"));
  assert.ok(migration.includes("grant select, insert on public.urbanbuying_service_enquiries to authenticated"));
});

test("admin endpoint rejects unsupported HTTP methods and handles preflight", () => {
  assert.ok(endpoint.includes('req.method === "OPTIONS"'));
  assert.ok(endpoint.includes('req.method !== "POST"'));
  assert.ok(endpoint.includes("POST required"));
  assert.ok(endpoint.includes('Access-Control-Allow-Methods": "POST, OPTIONS"'));
});

test("privileged database credentials remain server-side and database errors are not leaked", () => {
  assert.ok(endpoint.includes('Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")'));
  assert.equal(endpoint.includes("console.log("), false);
  assert.equal(endpoint.includes("console.error("), false);
  assert.ok(endpoint.includes("Admin permission check failed"));
  assert.ok(endpoint.includes("Could not load service enquiries"));
  assert.ok(endpoint.includes("Could not update service enquiry"));
  assert.equal(endpoint.includes("error: error.message"), false);
});

test("service enquiry admin CORS permits only production and exact trusted HTTPS preview origins", () => {
  assert.ok(endpoint.includes('new Set(["https://urbanbuying.com", "https://www.urbanbuying.com"])'));
  assert.ok(endpoint.includes("allowedOrigins.has(origin)"));
  assert.ok(endpoint.includes('parsed.protocol === "https:" && parsed.origin === origin'));
  assert.ok(endpoint.includes("/^leadpilot1-[a-z0-9-]+-rgawande432-2767\\\\.vercel\\\\.app$/"));
  assert.ok(endpoint.includes('"Vary": "Origin"'));
  assert.equal(endpoint.includes('"Access-Control-Allow-Origin": "*"'), false);
});

test("service enquiry admin rejects malformed and non-object JSON before reading action fields", () => {
  assert.ok(endpoint.includes('error: "Invalid JSON"'));
  assert.ok(endpoint.includes('typeof body !== "object" || Array.isArray(body)'));
  assert.ok(endpoint.includes('error: "JSON object required"'));
  assert.ok(endpoint.includes("const payload = body as Record<string, unknown>"));
  assert.ok(endpoint.includes("String(payload.action || \"\")"));
});
