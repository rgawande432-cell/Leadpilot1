import { assertEquals, assertRejects, assertMatch } from "jsr:@std/assert";
import { BUYER_OTP_POLICY, createBuyerOtpChallenge, verifyBuyerOtpChallenge } from "./otp.ts";

Deno.test("buyer OTP uses six digits, a hash and a ten-minute expiry", async () => {
  const now = Date.parse("2026-12-22T10:00:00.000Z");
  const challenge = await createBuyerOtpChallenge("synthetic-challenge", now);
  assertMatch(challenge.code, /^\d{6}$/);
  assertMatch(challenge.codeHash, /^[0-9a-f]{64}$/);
  assertEquals(challenge.expiresAt, new Date(now + 600_000).toISOString());
  assertEquals(BUYER_OTP_POLICY.maxAttempts, 5);
});

Deno.test("buyer OTP verifies a correct code and rejects an incorrect code", async () => {
  const challenge = await createBuyerOtpChallenge("test-challenge", 1_000);
  const common = {
    challengeId: "test-challenge",
    expectedHash: challenge.codeHash,
    expiresAt: challenge.expiresAt,
    attempts: 0,
    now: 2_000,
  };
  assertEquals(await verifyBuyerOtpChallenge({ ...common, submittedCode: challenge.code }), "verified");
  assertEquals(await verifyBuyerOtpChallenge({ ...common, submittedCode: "000000" }), challenge.code === "000000" ? "verified" : "invalid");
});

Deno.test("buyer OTP rejects malformed codes, expires challenges and locks after five attempts", async () => {
  const challenge = await createBuyerOtpChallenge("edge-challenge", 10_000);
  const common = {
    challengeId: "edge-challenge",
    expectedHash: challenge.codeHash,
    expiresAt: challenge.expiresAt,
    now: 10_001,
  };
  assertEquals(await verifyBuyerOtpChallenge({ ...common, attempts: 0, submittedCode: "12ab56" }), "invalid");
  assertEquals(await verifyBuyerOtpChallenge({ ...common, attempts: 5, submittedCode: challenge.code }), "locked");
  assertEquals(await verifyBuyerOtpChallenge({ ...common, attempts: 0, submittedCode: challenge.code, now: 610_000 }), "expired");
});

Deno.test("buyer OTP refuses empty challenge IDs", async () => {
  await assertRejects(() => createBuyerOtpChallenge(" "));
});
