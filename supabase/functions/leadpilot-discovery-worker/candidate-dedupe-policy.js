import { canonicalizePublicPostUrl } from "./public-customer-post-policy.js";

const publicationDate = (value) => {
  for (const candidate of [value?.date, value?.published_at, value?.publishedDate]) {
    if (typeof candidate !== "string") continue;
    const raw = candidate.trim();
    if (raw && Number.isFinite(Date.parse(raw))) return raw;
  }
  return "";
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
    if (item?.queryTargetMatch === false) {
      rejectedUrlCount++;
      continue;
    }
    const canonicalUrl = canonicalizePublicPostUrl(item?.url);
    if (!canonicalUrl) {
      rejectedUrlCount++;
      continue;
    }
    const normalized = { ...item, url: canonicalUrl };
    const normalizedDate = publicationDate(normalized);
    if (normalizedDate) normalized.date = normalizedDate;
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
    const winnerDate = publicationDate(winner);
    if (winnerDate) {
      // Normalize alternate provider date fields into the worker's canonical date field.
      winner.date = winnerDate;
    } else if (publicationDate(other)) {
      winner.date = publicationDate(other);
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
