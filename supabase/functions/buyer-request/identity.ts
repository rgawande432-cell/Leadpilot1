export function normalizeBuyerRequestRequirement(value: unknown): string {
  return String(value ?? "").normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
}

function normalizeIdentityPart(value: unknown): string {
  return String(value ?? "").normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
}

const digest = async (value: string): Promise<string> => {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes)).map((x) => x.toString(16).padStart(2, "0")).join("");
};

export async function createBuyerRequestDedupeKey(
  contactHash: string,
  category: string,
  location: string,
  requirement: string,
  day: string,
): Promise<string> {
  return await digest([
    contactHash,
    normalizeIdentityPart(category),
    normalizeIdentityPart(location),
    normalizeBuyerRequestRequirement(requirement),
    day,
  ].join(":"));
}
