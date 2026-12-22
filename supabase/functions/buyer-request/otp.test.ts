import { assertEquals, assertRejects, assertMatch } from "jsr:@std/assert";
import { BUYER_OTP_POLICY, buyerOtpCandidateHash, createBuyerOtpChallenge, deliverBuyerOtp, verifyBuyerOtpChallenge } from "./otp.ts";

const key = "isolated-test-key-not-a-production-secret-32chars";

Deno.test("buyer OTP uses six digits, keyed hash and ten-minute expiry", async () => {
  const now = Date.parse("2026-12-22T10:00:00.000Z");
  const challenge = await createBuyerOtpChallenge("synthetic-challenge", key, now);
  assertMatch(challenge.code, /^\\d{6}$/);
  assertMatch(challenge.codeHash, /^[0-9a-f]{64}$/);
  assertEquals(challenge.expiresAt, new Date(now + 600_000).toISOString());
  assertEquals(BUYER_OTP_POLICY.maxAttempts, 5);
});

Deno.test("correct code verifies and wrong code fails", async () => {
  const challenge = await createBuyerOtpChallenge("test-challenge", key, 1_000);
  const common = { challengeId:"test-challenge", expectedHash:challenge.codeHash, signingKey:key, expiresAt:challenge.expiresAt, attempts:0, now:2_000 };
  assertEquals(await verifyBuyerOtpChallenge({ ...common, submittedCode:challenge.code }), "verified");
  const wrong = challenge.code === "000000" ? "000001" : "000000";
  assertEquals(await verifyBuyerOtpChallenge({ ...common, submittedCode:wrong }), "invalid");
});

Deno.test("OTP rejects malformed, expired and locked challenges", async () => {
  const challenge = await createBuyerOtpChallenge("edge-challenge", key, 10_000);
  const common = { challengeId:"edge-challenge", expectedHash:challenge.codeHash, signingKey:key, expiresAt:challenge.expiresAt, now:10_001 };
  assertEquals(await verifyBuyerOtpChallenge({ ...common, attempts:0, submittedCode:"12ab56" }), "invalid");
  assertEquals(await verifyBuyerOtpChallenge({ ...common, attempts:5, submittedCode:challenge.code }), "locked");
  assertEquals(await verifyBuyerOtpChallenge({ ...common, attempts:0, submittedCode:challenge.code, now:610_000 }), "expired");
});

Deno.test("OTP requires challenge ID and a strong signing key", async () => {
  await assertRejects(() => createBuyerOtpChallenge(" ", key));
  await assertRejects(() => createBuyerOtpChallenge("challenge", "weak"));
  await assertRejects(() => buyerOtpCandidateHash("challenge", "12ab56", key));
});

Deno.test("provider-neutral delivery stays disabled without an adapter and requires a receipt", async () => {
  assertEquals(await deliverBuyerOtp(null, { channel:"email", destination:"buyer@example.test", code:"123456" }), {status:"provider_not_configured"});
  await assertRejects(() => deliverBuyerOtp({ send: async () => ({ providerMessageId:"" }) }, { channel:"phone", destination:"+919000000000", code:"123456" }));
  assertEquals(await deliverBuyerOtp({ send: async () => ({ providerMessageId:"synthetic-provider-receipt" }) }, { channel:"email", destination:"buyer@example.test", code:"123456" }), {status:"accepted",providerMessageId:"synthetic-provider-receipt"});
});
