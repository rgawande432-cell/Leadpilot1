import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const endpoint = readFileSync(new URL("../../supabase/functions/buyer-request/index.ts", import.meta.url), "utf8");
const otp = readFileSync(new URL("../../supabase/functions/buyer-request/otp.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../../supabase/migrations/20261224100000_buyer_request_bound_otp_proofs.sql", import.meta.url), "utf8");
const portal = readFileSync(new URL("../../buyer-request.html", import.meta.url), "utf8");

test("buyer endpoint exposes only OTP start, verify and proof-backed submit operations", () => {
  assert.match(endpoint, /operation === "start"/);
  assert.match(endpoint, /operation === "verify"/);
  assert.match(endpoint, /operation === "submit"/);
  assert.match(endpoint, /OTP verification is required before submission/);
  assert.doesNotMatch(endpoint, /rpc\(["']submit_urbanleads_buyer_request["']/);
});

test("challenge destination is derived from the stored draft and keyed with server HMAC", () => {
  assert.match(endpoint, /otp_channel_kind: channel, otp_channel_hash: channelHash/);
  assert.match(endpoint, /hmac\(secret, \['urbanleads-otp-contact-v1'/);
  assert.match(migration, /v_expected_channel_hash:=coalesce\(v_payload->>'otp_channel_hash',''\)/);
  assert.match(migration, /v_payload->>'otp_channel_kind'.*p_channel_kind/s);
});

test("final submission verifies signed proof before atomic database consumption", () => {
  assert.match(endpoint, /verifyProof\(getOtpSecret\(\), getProofToken\(body\), draftId, challengeId\)/);
  assert.match(endpoint, /consume_urbanleads_buyer_request_otp_proof/);
  assert.match(migration, /SELECT d\.payload[\s\S]*?FOR UPDATE/);
  assert.match(migration, /SET consumed_at=now\(\)/);
  assert.match(migration, /public\.submit_urbanleads_buyer_request\(v_payload\)/);
});

test("provider is checked before draft creation and delivery errors fail closed", () => {
  assert.ok(endpoint.indexOf("isOtpProviderConfigured(env)") < endpoint.indexOf("create_urbanleads_buyer_request_draft"));
  assert.match(otp, /class ProviderNotConfiguredError/);
  assert.match(otp, /class ProviderDeliveryError/);
});

test("buyer form cannot bypass the three-step OTP flow", () => {
  assert.match(portal, /operation:'start'/);
  assert.match(portal, /operation:'verify'/);
  assert.match(portal, /operation:'submit'/);
  assert.match(portal, /proof\}\)/);
});

test("OTP delivery failures return a generic unavailable response without exposing provider details", () => {
  assert.ok(endpoint.includes("await provider.send({ channel, destination, code, expiresInSeconds: 600 })"));
  assert.ok(endpoint.includes("Verification delivery is unavailable. No request was submitted."));
  assert.ok(endpoint.includes("catch {"));
  assert.doesNotMatch(endpoint, /console\\.(?:log|error|warn)/i);
});

test("OTP database and proof failures never return successful submission acknowledgements", () => {
  assert.ok(endpoint.includes("if (challenge.error) {"));
  assert.ok(endpoint.includes("if (result.error) return respond(req, 500, { success: false"));
  assert.ok(endpoint.includes("if (result.data?.success === false) return respond(req, 409, { success: false"));
  assert.ok(endpoint.includes("await db.from(\"urbanleads_buyer_request_drafts\").delete().eq(\"id\", draftId)"));
});

test("failed OTP challenge creation and delivery delete the orphan draft", () => {
  assert.match(endpoint, /if \(challenge\.error\) \{\s*await db\.from\("urbanleads_buyer_request_drafts"\)\.delete\(\)\.eq\("id", draftId\)/);
  assert.match(endpoint, /catch \{\s*await db\.from\("urbanleads_buyer_request_drafts"\)\.delete\(\)\.eq\("id", draftId\)/);
  assert.match(migration, /ON DELETE CASCADE/);
});

test("OTP values use cryptographic unbiased randomness rather than Math.random",()=>{
 assert.match(otp,/crypto\.getRandomValues/);
 assert.match(otp,/unbiasedLimit/);
 assert.match(otp,/randomUint32/);
 assert.doesNotMatch(otp,/Math\.random/);
});
