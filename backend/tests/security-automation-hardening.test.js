import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url), "utf8");
const buyerRequest = readFileSync(new URL("../../supabase/functions/buyer-request/index.ts", import.meta.url), "utf8");

test("scheduled discovery worker rejects missing and short tokens before privileged client creation", () => {
  const tokenGuard = worker.indexOf('if(token.length<32)return json({error:"Unauthorized"},401)');
  const clientCreation = worker.indexOf("createClient(url,service)");
  assert.ok(tokenGuard >= 0 && clientCreation > tokenGuard);
  assert.match(worker, /req\.method!==["']POST["']/);
});

test("discovery worker verifies the stored token before reading provider secrets", () => {
  const verify = worker.indexOf('admin.rpc("verify_leadpilot_discovery_worker_token"');
  const secretRead = worker.indexOf('admin.rpc("get_urbanleads_searxng_api_key"');
  assert.ok(verify >= 0 && secretRead > verify);
  assert.match(worker, /Deno\.env\.get\(["']SUPABASE_SERVICE_ROLE_KEY["']\)/);
  assert.doesNotMatch(worker, /\bservice_role\s*[:=]\s*["'][^"']{20,}["']/i);
});

test("buyer-request endpoint enforces explicit consent before privileged database access", () => {
  const consent = buyerRequest.indexOf("hasExplicitBuyerRequestConsent(body.consent)");
  const privilegedClient = buyerRequest.indexOf('Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")');
  const submit = buyerRequest.indexOf('db.rpc("submit_urbanleads_buyer_request"');
  assert.ok(consent >= 0 && privilegedClient > consent && submit > privilegedClient);
  assert.match(buyerRequest, /consent_at:\s*new Date\(\)\.toISOString\(\)/);
});

test("buyer-request endpoint hashes contact identity and returns generic server errors", () => {
  assert.match(buyerRequest, /crypto\.subtle\.digest\(["']SHA-256["']/);
  assert.match(buyerRequest, /contact_hash:\s*contactHash/);
  assert.match(buyerRequest, /catch\s*\{\s*return respond\(400,\s*\{ success: false, error: "Invalid request body\." \}\);/);
});
