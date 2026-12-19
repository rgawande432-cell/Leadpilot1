import { toSignalDate } from "./signal-date-policy.js";

/**
 * Return only a provider-supplied publication timestamp.
 * Crawl/ingestion timestamps (created_at, fetched_at, indexed_at) are never
 * substitutes for the original source publication date.
 */
export function resolveSourcePublicationDate(item, now = Date.now()) {
  if (!item || typeof item !== "object" || Array.isArray(item)) return "";
  for (const candidate of [item.date, item.published_at, item.publishedAt, item.publishedDate]) {
    if (typeof candidate !== "string" || !candidate.trim()) continue;
    if (toSignalDate(candidate, now) !== null) return candidate.trim();
  }
  return "";
}
