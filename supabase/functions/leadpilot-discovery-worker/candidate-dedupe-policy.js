import { canonicalizePublicPostUrl } from "./public-customer-post-policy.js";

const publicationDate = (value) => {
  for (const candidate of [value?.date, value?.published_at, value?.publishedAt, value?.publishedDate]) {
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
    const canonicalUrl = canonicalizePublicPostUrl(item?.url);
    if (!canonicalUrl) {
      rejectedUrlCount++;
      continue;
    }
    const sourceProvider = String(item?.provider || "unknown").slice(0, 80) || "unknown";
    const normalized = { ...item, url: canonicalUrl, provider_sources: [sourceProvider] };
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
    const providerSources = [...new Set([...(Array.isArray(winner.provider_sources) ? winner.provider_sources : [winner.provider || "unknown"]), ...(Array.isArray(other.provider_sources) ? other.provider_sources : [other.provider || "unknown"])].map((value) => String(value || "unknown").slice(0, 80)))].sort();
    winner.provider_sources = providerSources;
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

/**
 * Select a deterministic, provider-balanced prefix for downstream AI and qualification.
 * Round-robin selection prevents earlier provider result batches from consuming
 * the entire bounded candidate budget. It does not change any qualification gate.
 */
export function selectBalancedPublicPostCandidates(items = [], limit = 60) {
  const input = Array.isArray(items) ? items : [];
  const cap = Number.isSafeInteger(limit) ? Math.max(0, Math.min(500, limit)) : 60;
  const queues = new Map();
  for (const item of input) {
    const sources = Array.isArray(item?.provider_sources) && item.provider_sources.length
      ? [...new Set(item.provider_sources.map((source) => String(source || "unknown").slice(0, 80) || "unknown"))].sort()
      : [String(item?.provider || "unknown").slice(0, 80) || "unknown"];
    for (const provider of sources) {
      if (!queues.has(provider)) queues.set(provider, []);
      queues.get(provider).push(item);
    }
  }
  const providers = [...queues.keys()];
  const selected = [];
  const selectedObjects = new Set();
  const selectedByProvider = {};
  let cursor = 0;
  while (selected.length < cap && providers.length) {
    let nextIndex = -1;
    let nextItem;
    for (let offset = 0; offset < providers.length; offset++) {
      const index = (cursor + offset) % providers.length;
      const queue = queues.get(providers[index]);
      while (queue.length && selectedObjects.has(queue[0])) queue.shift();
      if (queue.length) {
        nextIndex = index;
        nextItem = queue.shift();
        break;
      }
    }
    if (nextIndex < 0) break;
    const provider = providers[nextIndex];
    selected.push(nextItem);
    selectedObjects.add(nextItem);
    selectedByProvider[provider] = (selectedByProvider[provider] || 0) + 1;
    cursor = (nextIndex + 1) % providers.length;
  }
  const availableByProvider = {};
  for (const [provider, queue] of queues) {
    availableByProvider[provider] = queue.length + (selectedByProvider[provider] || 0);
  }
  return {
    items: selected,
    inputCount: input.length,
    selectedCount: selected.length,
    omittedCount: Math.max(0, input.length - selected.length),
    availableByProvider,
    selectedByProvider,
  };
}
