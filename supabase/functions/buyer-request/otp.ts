const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

async function hmacHex(secret: string, value: string): Promise<string> {
  if (!secret || secret.length < 32) throw new Error("OTP signing key is not configured");
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const bytes = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes)).map((v) => v.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
}

export async function createBuyerOtpChallenge(
  challengeId: string, signingKey: string, now = Date.now(),
): Promise<{ code: string; codeHash: string; expiresAt: string; maxAttempts: number }> {
  if (!challengeId.trim()) throw new Error("A challenge ID is required");
  const random = new Uint32Array(1);
  const ceiling = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  let value: number;
  do { crypto.getRandomValues(random); value = random[0]; } while (value >= ceiling);
  const code = String(value % 1_000_000).padStart(6, "0");
  return {
    code,
    codeHash: await hmacHex(signingKey, challengeId + ":" + code),
    expiresAt: new Date(now + OTP_TTL_MS).toISOString(),
    maxAttempts: OTP_MAX_ATTEMPTS,
  };
}

export async function buyerOtpCandidateHash(challengeId: string, code: string, signingKey: string): Promise<string> {
  if (!/^\\d{6}$/.test(code)) throw new Error("OTP must contain six digits");
  return hmacHex(signingKey, challengeId + ":" + code);
}

export async function verifyBuyerOtpChallenge(input: {
  challengeId: string; submittedCode: string; expectedHash: string; signingKey: string;
  expiresAt: string; attempts: number; now?: number;
}): Promise<"verified" | "invalid" | "expired" | "locked"> {
  const now = input.now ?? Date.now();
  if (input.attempts >= OTP_MAX_ATTEMPTS) return "locked";
  const expiry = Date.parse(input.expiresAt);
  if (!Number.isFinite(expiry) || expiry <= now) return "expired";
  if (!/^\\d{6}$/.test(input.submittedCode)) return "invalid";
  const candidate = await buyerOtpCandidateHash(input.challengeId, input.submittedCode, input.signingKey);
  return constantTimeEqual(candidate, input.expectedHash) ? "verified" : "invalid";
}

export interface BuyerOtpDeliveryAdapter {
  send(input: { channel: "email" | "phone"; destination: string; code: string }): Promise<{ providerMessageId: string }>;
}

export async function deliverBuyerOtp(
  adapter: BuyerOtpDeliveryAdapter | null,
  input: { channel: "email" | "phone"; destination: string; code: string },
): Promise<{ status: "provider_not_configured" } | { status: "accepted"; providerMessageId: string }> {
  if (!adapter) return { status: "provider_not_configured" };
  const result = await adapter.send(input);
  if (!result.providerMessageId) throw new Error("Delivery adapter must return a provider receipt ID");
  return { status: "accepted", providerMessageId: result.providerMessageId };
}

export const BUYER_OTP_POLICY = Object.freeze({ ttlMs: OTP_TTL_MS, maxAttempts: OTP_MAX_ATTEMPTS });
