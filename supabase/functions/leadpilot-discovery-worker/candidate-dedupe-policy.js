import { canonicalizePublicPostUrl } from "./public-customer-post-policy.js";

const hasValidPublicationDate = (value) => {
  const raw = String(value?.date ?? value?.published_at ?? value?.publishedDate ?? "").trim();
  return !!raw && Number.isFinite(Date.parse(raw));
};

/**
 * Deduplicate candidate posts by canonical public-post URL.
 * Keep the richest evidence without discarding a valid publication date
 * supplied by another provider for the same canonical post.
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
    const normalizedWins =
      evidenceLength(normalized) > evidenceLength(previous) ||
      (evidenceLength(normalized) === evidenceLength(previous) &&
        titleLength(normalized) > titleLength(previous));
    const winner = normalizedWins ? normalized : previous;
    const other = normalizedWins ? previous : normalized;
    if (!hasValidPublicationDate(winner) && hasValidPublicationDate(other)) {
      winner.date = String(other.date ?? other.published_at ?? other.publishedDate).trim();
    }
    byUrl.set(canonicalUrl, winner);
  }
  return {
    items: [...byUrl.values()],
    inputCount: Array.isArray(items) ? items.length : 0,
    duplicateUrlCount,
    rejectedUrlCount,
  };
}
