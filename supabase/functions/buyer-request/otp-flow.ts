export type BuyerOtpChannel = "email" | "phone";
export type BuyerContactPreference = "phone_call" | "whatsapp" | "email" | "no_preference";

export function resolveBuyerOtpChannel(preference: string, phone: string, email: string): { channel: BuyerOtpChannel; destination: string } | null {
  if (preference === "email") return email ? { channel: "email", destination: email.trim().toLowerCase() } : null;
  if (preference === "phone_call" || preference === "whatsapp") return phone ? { channel: "phone", destination: phone.replace(/\D/g, "") } : null;
  if (preference !== "no_preference") return null;
  if (phone) return { channel: "phone", destination: phone.replace(/\D/g, "") };
  if (email) return { channel: "email", destination: email.trim().toLowerCase() };
  return null;
}

export async function hashBuyerOtpChannel(channel: BuyerOtpChannel, destination: string): Promise<string> {
  const normalized = channel === "phone" ? destination.replace(/\D/g, "") : destination.trim().toLowerCase();
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(channel + ":" + normalized));
  return Array.from(new Uint8Array(bytes)).map((v) => v.toString(16).padStart(2, "0")).join("");
}

type RpcResult = { data: unknown; error: unknown | null };
type Rpc = (name: string, args: Record<string, unknown>) => Promise<RpcResult>;

/** Calls only the verified wrapper; proof consumption and request insertion share one DB transaction. */
export async function submitBuyerRequestWithVerifiedOtp(
  rpc: Rpc, payload: Record<string, unknown>, challengeId: string, channelHash: string,
): Promise<RpcResult> {
  if (!challengeId || !/^[0-9a-f]{64}$/.test(channelHash)) {
    return { data: null, error: new Error("Verified buyer contact proof is required") };
  }
  return await rpc("submit_urbanleads_buyer_request_verified", {
    p_payload: payload, p_challenge_id: challengeId, p_channel_hash: channelHash,
  });
}
