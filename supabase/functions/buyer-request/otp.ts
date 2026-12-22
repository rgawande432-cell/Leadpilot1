const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

async function digestChallenge(challengeId: string, code: string): Promise<string> {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(challengeId + ":" + code),
  );
  return Array.from(new Uint8Array(bytes)).map((v) => v.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
}

/** Generate a short-lived OTP. The plaintext code is returned only to the trusted delivery adapter. */
export async function createBuyerOtpChallenge(
  challengeId: string,
  now = Date.now(),
): Promise<{ code: string; codeHash: string; expiresAt: string; maxAttempts: number }> {
  if (!challengeId.trim()) throw new Error("A challenge ID is required");
  const random = new Uint32Array(1);
  const ceiling = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  let value: number;
  do {
    crypto.getRandomValues(random);
    value = random[0];
  } while (value >= ceiling);
  const code = String(value % 1_000_000).padStart(6, "0");
  return {
    code,
    codeHash: await digestChallenge(challengeId, code),
    expiresAt: new Date(now + OTP_TTL_MS).toISOString(),
    maxAttempts: OTP_MAX_ATTEMPTS,
  };
}

/** Verify without persisting state. Caller must atomically increment attempts and consume success in storage. */
export async function verifyBuyerOtpChallenge(input: {
  challengeId: string;
  submittedCode: string;
  expectedHash: string;
  expiresAt: string;
  attempts: number;
  now?: number;
}): Promise<"verified" | "invalid" | "expired" | "locked"> {
  const now = input.now ?? Date.now();
  if (input.attempts >= OTP_MAX_ATTEMPTS) return "locked";
  const expiry = Date.parse(input.expiresAt);
  if (!Number.isFinite(expiry) || expiry <= now) return "expired";
  if (!/^\d{6}$/.test(input.submittedCode)) return "invalid";
  const candidate = await digestChallenge(input.challengeId, input.submittedCode);
  return constantTimeEqual(candidate, input.expectedHash) ? "verified" : "invalid";
}

export const BUYER_OTP_POLICY = Object.freeze({
  ttlMs: OTP_TTL_MS,
  maxAttempts: OTP_MAX_ATTEMPTS,
});
