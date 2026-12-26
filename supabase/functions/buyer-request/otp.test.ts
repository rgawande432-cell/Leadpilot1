import { assertEquals, assertRejects } from "jsr:@std/assert@1";
import { configuredProvider, generateOtp, isOtpProviderConfigured, issueProof, ProviderDeliveryError, ProviderNotConfiguredError, sha256, verifyProof } from "./otp.ts";

Deno.test("HMAC proof rejects tampering", async () => {
  const token = await issueProof("x".repeat(40), "draft-a", "challenge-a", await sha256("phone"), 1_000_000);
  const [body, signature] = token.split(".");
  const result = await verifyProof("x".repeat(40), body + "." + signature.slice(0, -1) + (signature.endsWith("0") ? "1" : "0"), "draft-a", "challenge-a", 1_000_001);
  assertEquals(result.valid, false);
});
Deno.test("HMAC proof rejects expiry", async () => {
  const token = await issueProof("x".repeat(40), "draft-a", "challenge-a", await sha256("phone"), 1_000_000);
  assertEquals((await verifyProof("x".repeat(40), token, "draft-a", "challenge-a", 1_240_001)).valid, false);
});
Deno.test("HMAC proof is bound to draft and challenge", async () => {
  const token = await issueProof("x".repeat(40), "draft-a", "challenge-a", await sha256("phone"), 1_000_000);
  assertEquals((await verifyProof("x".repeat(40), token, "draft-b", "challenge-a", 1_000_001)).valid, false);
  assertEquals((await verifyProof("x".repeat(40), token, "draft-a", "challenge-b", 1_000_001)).valid, false);
});
Deno.test("HMAC proof rejects wrong secret and malformed token", async () => {
  const token = await issueProof("x".repeat(40), "draft-a", "challenge-a", await sha256("phone"), 1_000_000);
  assertEquals((await verifyProof("y".repeat(40), token, "draft-a", "challenge-a", 1_000_001)).valid, false);
  assertEquals((await verifyProof("x".repeat(40), token + ".extra", "draft-a", "challenge-a", 1_000_001)).valid, false);
});
Deno.test("missing provider fails closed without delivery", async () => {
  const provider = configuredProvider(() => undefined);
  await assertRejects(() => provider.send({ channel: "phone", destination: "+919000000000", code: "123456", expiresInSeconds: 600 }), ProviderNotConfiguredError);
});
Deno.test("provider errors fail closed and are not surfaced", async () => {
  const provider = configuredProvider((key) => key === "BUYER_OTP_PROVIDER_URL" ? "https://otp.invalid/send" : "test-key", async () => new Response("secret provider body", { status: 503 }));
  await assertRejects(() => provider.send({ channel: "phone", destination: "+919000000000", code: "123456", expiresInSeconds: 600 }), ProviderDeliveryError);
});
Deno.test("provider rejects non-HTTPS endpoint", async () => {
  const provider = configuredProvider((key) => key === "BUYER_OTP_PROVIDER_URL" ? "http://otp.invalid/send" : "test-key");
  await assertRejects(() => provider.send({ channel: "email", destination: "test@example.com", code: "123456", expiresInSeconds: 600 }), ProviderNotConfiguredError);
});

Deno.test("provider configuration is checked before challenge creation", () => {
  assertEquals(isOtpProviderConfigured(() => undefined), false);
  assertEquals(isOtpProviderConfigured((key) => key === "BUYER_OTP_PROVIDER_URL" ? "http://otp.invalid" : "key"), false);
  assertEquals(isOtpProviderConfigured((key) => key === "BUYER_OTP_PROVIDER_URL" ? "https://otp.invalid" : "key"), true);
});

Deno.test("OTP generation uses unbiased 32-bit sampling and always returns six digits", () => {
  const samples = [4_294_000_000, 1_234_567];
  const code = generateOtp(() => samples.shift()!);
  assertEquals(code, "234567");
  assertEquals(generateOtp(() => 7), "000007");
});
