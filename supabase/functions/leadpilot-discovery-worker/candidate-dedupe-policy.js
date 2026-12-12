import { canonicalizePublicPostUrl } from "./public-customer-post-policy.js";

/**
 * Deduplicate candidate posts by canonical public-post URL.
 * Keep distinct URLs distinct; when a URL repeats, retain the richest source evidence.
 */
export function deduplicatePublicPostCandidates(items = []) {
  const byUrl = new Map();
  let rejectedUrlCount = 0;
  let duplicateUrlCount = 0;
  for (const item of Array.isArray(items) ? items : []) {
    const canonicalUrl = canonicalizePublicPostUrl(item?.url);
    if (!canonicalUrl) {
      rejectedUrlCount++;
      continue;
    }
    const normalized = { ...item, url: canonicalUrl };
    const previous = byUrl.get(canonicalUrl);
    if (!previous) {
      byUrl.set(canonicalUrl, normalized);
      continue;
    }
    duplicateUrlCount++;
    const evidenceLength = (value) => String(value?.description || "").trim().length;
    const titleLength = (value) => String(value?.title || "").trim().length;
    if (
      evidenceLength(normalized) > evidenceLength(previous) ||
      (evidenceLength(normalized) === evidenceLength(previous) &&
        titleLength(normalized) > titleLength(previous))
    ) {
      byUrl.set(canonicalUrl, normalized);
    }
  }
  return {
    items: [...byUrl.values()],
    inputCount: Array.isArray(items) ? items.length : 0,
    duplicateUrlCount,
    rejectedUrlCount,
  };
}
