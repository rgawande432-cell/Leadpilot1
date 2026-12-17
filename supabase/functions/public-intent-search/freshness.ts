export const MAX_PUBLIC_POST_AGE_MS = 21 * 24 * 60 * 60 * 1000;

export function isFreshPublishedDate(
  value: unknown,
  now: number = Date.now(),
  maxAgeMs: number = MAX_PUBLIC_POST_AGE_MS,
): boolean {
  if (typeof value !== "string" || !value.trim()) return false;
  const publishedAt = Date.parse(value.trim());
  if (!Number.isFinite(publishedAt)) return false;
  const ageMs = now - publishedAt;
  return ageMs >= 0 && ageMs <= maxAgeMs;
}
