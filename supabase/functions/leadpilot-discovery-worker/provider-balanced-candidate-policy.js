/**
 * Select a bounded, provider-balanced slice of already-approved and deduplicated
 * public-post candidates. This changes only processing order, never eligibility.
 */
export function selectProviderBalancedCandidates(items, limit = 60) {
  if (!Array.isArray(items)) return [];
  const parsedLimit = Number(limit);
  const safeLimit = Number.isFinite(parsedLimit) ? Math.max(0, Math.min(200, Math.floor(parsedLimit))) : 60;
  if (!safeLimit) return [];

  const providers = [];
  const buckets = new Map();
  for (const item of items) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const provider = String(item.provider || "unknown").trim().slice(0, 80) || "unknown";
    if (!buckets.has(provider)) {
      buckets.set(provider, []);
      providers.push(provider);
    }
    buckets.get(provider).push(item);
  }

  const selected = [];
  let cursor = 0;
  while (selected.length < safeLimit) {
    let added = false;
    for (const provider of providers) {
      const bucket = buckets.get(provider);
      if (cursor < bucket.length) {
        selected.push(bucket[cursor]);
        added = true;
        if (selected.length >= safeLimit) break;
      }
    }
    if (!added) break;
    cursor += 1;
  }
  return selected;
}
