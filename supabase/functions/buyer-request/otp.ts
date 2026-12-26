const encoder = new TextEncoder();

export type OtpChannel = "phone" | "email";
export interface OtpDelivery {
  send(input: { channel: OtpChannel; destination: string; code: string; expiresInSeconds: number }): Promise<void>;
}
export class ProviderNotConfiguredError extends Error {}
export class ProviderDeliveryError extends Error {}

export function normalizeContact(channel: OtpChannel, payload: Record<string, unknown>): string {
  if (channel === "phone") {
    const value = String(payload.phone ?? "").trim();
    const digits = value.replace(/\D/g, "");
    if (!/^[+\d\s()-]{7,24}$/.test(value) || digits.length < 7 || digits.length > 15) throw new Error("invalid_contact");
    return value;
  }
  const value = String(payload.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new Error("invalid_contact");
  return value;
}

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function hmac(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function fromBase64url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}
export async function issueProof(secret: string, draftId: string, challengeId: string, channelHash: string, now = Date.now()): Promise<string> {
  const payload = { v: 1, draftId, challengeId, channelHash, exp: now + 4 * 60 * 1000, nonce: crypto.randomUUID() };
  const encoded = base64url(encoder.encode(JSON.stringify(payload)));
  const signature = await hmac(secret, encoded);
  return encoded + "." + signature;
}
export async function verifyProof(secret: string, token: string, expectedDraftId: string, expectedChallengeId: string, now = Date.now()): Promise<{ valid: boolean; proofHash?: string; expiresAt?: number }> {
  try {
    const [encoded, signature, extra] = token.split(".");
    if (!encoded || !signature || extra !== undefined) return { valid: false };
    const expected = await hmac(secret, encoded);
    if (signature.length !== expected.length) return { valid: false };
    const a = new TextEncoder().encode(signature), b = new TextEncoder().encode(expected);
    let mismatch = 0;
    for (let i = 0; i < a.length; i++) mismatch |= a[i] ^ b[i];
    if (mismatch !== 0) return { valid: false };
    const payload = JSON.parse(new TextDecoder().decode(fromBase64url(encoded)));
    if (payload.v !== 1 || payload.draftId !== expectedDraftId || payload.challengeId !== expectedChallengeId ||
        typeof payload.exp !== "number" || payload.exp <= now || payload.exp > now + 4 * 60 * 1000 ||
        typeof payload.channelHash !== "string" || !/^[0-9a-f]{64}$/.test(payload.channelHash)) return { valid: false };
    return { valid: true, proofHash: await sha256(token), expiresAt: payload.exp };
  } catch { return { valid: false }; }
}

export function isOtpProviderConfigured(env: (key: string) => string | undefined): boolean {
  const endpoint = env("BUYER_OTP_PROVIDER_URL");
  const apiKey = env("BUYER_OTP_PROVIDER_API_KEY");
  if (!endpoint || !apiKey) return false;
  try { return new URL(endpoint).protocol === "https:"; } catch { return false; }
}
export function configuredProvider(env: (key: string) => string | undefined, fetcher: typeof fetch = fetch): OtpDelivery {
  const endpoint = env("BUYER_OTP_PROVIDER_URL");
  const apiKey = env("BUYER_OTP_PROVIDER_API_KEY");
  if (!endpoint || !apiKey) return { send: async () => { throw new ProviderNotConfiguredError("OTP delivery provider is not configured"); } };
  let url: URL;
  try { url = new URL(endpoint); } catch { return { send: async () => { throw new ProviderNotConfiguredError("OTP delivery provider is invalid"); } }; }
  if (url.protocol !== "https:") return { send: async () => { throw new ProviderNotConfiguredError("OTP delivery provider must use HTTPS"); } };
  return {
    send: async (input) => {
      try {
        const response = await fetcher(url, {
          method: "POST",
          headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
          body: JSON.stringify({ channel: input.channel, to: input.destination, code: input.code, ttl_seconds: input.expiresInSeconds }),
        });
        if (!response.ok) throw new ProviderDeliveryError("OTP provider rejected delivery");
      } catch { throw new ProviderDeliveryError("OTP delivery failed"); }
    },
  };
}
export function generateOtp(randomUint32: () => number = () => crypto.getRandomValues(new Uint32Array(1))[0]): string {
  const range = 0x1_0000_0000;
  const unbiasedLimit = Math.floor(range / 1_000_000) * 1_000_000;
  const sample = () => {
    const value = randomUint32();
    if (!Number.isInteger(value) || value < 0 || value >= range) {
      throw new Error("OTP random source returned an invalid 32-bit integer");
    }
    return value;
  };
  let value = sample();
  while (value >= unbiasedLimit) value = sample();
  return String(value % 1_000_000).padStart(6, "0");
}
