import { assertEquals } from "jsr:@std/assert";
import { hashBuyerOtpChannel, resolveBuyerOtpChannel, submitBuyerRequestWithVerifiedOtp } from "./otp-flow.ts";

Deno.test("contact preference chooses only the explicitly selected channel", () => {
  assertEquals(resolveBuyerOtpChannel("email", "+919876543210", "BUYER@example.test"), { channel: "email", destination: "buyer@example.test" });
  assertEquals(resolveBuyerOtpChannel("whatsapp", "+91 98765 43210", "buyer@example.test"), { channel: "phone", destination: "919876543210" });
  assertEquals(resolveBuyerOtpChannel("phone_call", "", "buyer@example.test"), null);
  assertEquals(resolveBuyerOtpChannel("no_preference", "", "buyer@example.test"), { channel: "email", destination: "buyer@example.test" });
  assertEquals(resolveBuyerOtpChannel("unexpected", "9876543210", ""), null);
});

Deno.test("verified proof is mandatory before any buyer request RPC is called", async () => {
  let calls = 0;
  const rpc = async () => { calls++; return { data: { success: true }, error: null }; };
  const result = await submitBuyerRequestWithVerifiedOtp(rpc, {}, "", "not-a-hash");
  assertEquals(result.data, null);
  assertEquals(calls, 0);
});

Deno.test("verified submission calls one atomic database wrapper and persists explicit contact preference", async () => {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const rpc = async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    return { data: { success: true, matched_business_count: 0 }, error: null };
  };
  const channelHash = await hashBuyerOtpChannel("phone", "+91 98765 43210");
  const result = await submitBuyerRequestWithVerifiedOtp(rpc, { preferred_contact_method: "whatsapp" }, "challenge-123", channelHash);
  assertEquals(result.error, null);
  assertEquals(calls.length, 1);
  assertEquals(calls[0].name, "submit_urbanleads_buyer_request_verified");
  assertEquals(calls[0].args.p_channel_hash, channelHash);
  assertEquals((calls[0].args.p_payload as Record<string, unknown>).preferred_contact_method, "whatsapp");
});

Deno.test("simultaneous replay attempts have one winner and one rejection", async () => {
  let consumed = false;
  const rpc = async () => {
    if (consumed) return { data: null, error: new Error("proof already consumed") };
    consumed = true;
    await Promise.resolve();
    return { data: { success: true }, error: null };
  };
  const hash = "a".repeat(64);
  const results = await Promise.all([
    submitBuyerRequestWithVerifiedOtp(rpc, {}, "same-challenge", hash),
    submitBuyerRequestWithVerifiedOtp(rpc, {}, "same-challenge", hash),
  ]);
  assertEquals(results.filter((r) => !r.error).length, 1);
  assertEquals(results.filter((r) => r.error).length, 1);
});
