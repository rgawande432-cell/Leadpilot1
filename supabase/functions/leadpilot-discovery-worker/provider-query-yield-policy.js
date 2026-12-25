const safeCount = (value) => Number.isSafeInteger(value) && value >= 0 ? value : 0;

function providerKeys(item) {
  const values = Array.isArray(item?.provider_sources) && item.provider_sources.length
    ? item.provider_sources
    : [item?.provider || "unknown"];
  return [...new Set(values.map((value) => String(value || "unknown").slice(0, 80) || "unknown"))];
}

/**
 * Measure the full deduplicated public-post pool, not the bounded AI/enrichment
 * sample. A URL returned by multiple providers contributes once to each source.
 * @param {{items?: any[], rawResultCounts?: Record<string, number>, classifyCandidate?: (item: any) => any}} [input]
 * @returns {Record<string, {rawResultCount: number, publicPostCount: number, freshPublicPostCount: number, qualifiedBuyerPostCount: number, localityMatchedQualifiedPostCount: number}>}
 */
export function summarizeProviderCandidateYield({ items = /** @type {any[]} */ ([]), rawResultCounts = /** @type {Record<string, number>} */ ({}), classifyCandidate = (item) => ({}) } = {}) {
  /** @type {Record<string, {rawResultCount: number, publicPostCount: number, freshPublicPostCount: number, qualifiedBuyerPostCount: number, localityMatchedQualifiedPostCount: number}>} */
  const providers = /** @type {Record<string, {rawResultCount: number, publicPostCount: number, freshPublicPostCount: number, qualifiedBuyerPostCount: number, localityMatchedQualifiedPostCount: number}>} */ ({});
  for (const item of Array.isArray(items) ? items : []) {
    let classification = {};
    try { classification = classifyCandidate(item) || {}; } catch {}
    for (const provider of providerKeys(item)) {
      const row = providers[provider] || (providers[provider] = {
        rawResultCount: safeCount(rawResultCounts[provider]),
        publicPostCount: 0,
        freshPublicPostCount: 0,
        qualifiedBuyerPostCount: 0,
        localityMatchedQualifiedPostCount: 0,
      });
      row.publicPostCount++;
      if (classification.fresh === true) row.freshPublicPostCount++;
      if (classification.qualification?.qualified === true) {
        row.qualifiedBuyerPostCount++;
        if (classification.areaMatch === true) row.localityMatchedQualifiedPostCount++;
      }
    }
  }
  for (const [provider, rawCount] of Object.entries(rawResultCounts || {})) {
    if (!providers[provider]) providers[provider] = {
      rawResultCount: safeCount(rawCount),
      publicPostCount: 0,
      freshPublicPostCount: 0,
      qualifiedBuyerPostCount: 0,
      localityMatchedQualifiedPostCount: 0,
    };
    else providers[provider].rawResultCount = safeCount(rawCount);
  }
  return providers;
}

/**
 * Per-query funnel counts; caller supplies the existing strict classifier and URL policy.
 * @param {any[]} [results]
 * @param {(item: any) => any} [classifyCandidate]
 * @param {(url: string) => boolean} [isApprovedPostUrl]
 */
export function summarizeProviderQueryYield(results = /** @type {any[]} */ ([]), classifyCandidate = (item) => ({}), isApprovedPostUrl = (url) => false) {
  const input = Array.isArray(results) ? results : [];
  let approvedPublicPosts = 0;
  let freshPublicPosts = 0;
  let qualifiedBuyerPosts = 0;
  let localityMatchedQualifiedBuyerPosts = 0;
  for (const item of input) {
    let approved = false;
    try { approved = isApprovedPostUrl(item?.url) === true; } catch {}
    if (!approved) continue;
    approvedPublicPosts++;
    let classification = {};
    try { classification = classifyCandidate(item) || {}; } catch {}
    if (classification.fresh === true) freshPublicPosts++;
    if (classification.qualification?.qualified === true) {
      qualifiedBuyerPosts++;
      if (classification.areaMatch === true) localityMatchedQualifiedBuyerPosts++;
    }
  }
  return {
    approvedPublicPosts,
    freshPublicPosts,
    qualifiedBuyerPosts,
    localityMatchedQualifiedBuyerPosts,
  };
}
