const safeCount = (value) => Math.max(0, Math.min(10000, Math.floor(Number.isFinite(Number(value)) ? Number(value) : 0)));
/** @param {{searxngStats?: Record<string, any>, queryDiagnostics?: Array<Record<string, any>>}} [input] */
export function sanitizeProviderDiagnostics({ searxngStats = {}, queryDiagnostics = [] } = {}) {
  const engineCounts = {};
  if (searxngStats.engineCounts && typeof searxngStats.engineCounts === "object" && !Array.isArray(searxngStats.engineCounts)) {
    for (const [key, value] of Object.entries(searxngStats.engineCounts).slice(0, 20)) {
      if (/^[a-z0-9_-]{1,40}$/i.test(key)) engineCounts[key] = safeCount(value);
    }
  }
  // Keep engine identifiers for diagnosis, but never persist provider error text.
  const unresponsiveEngines = [...new Set(
    (Array.isArray(searxngStats.unresponsiveEngines) ? searxngStats.unresponsiveEngines : [])
      .slice(0, 20)
      .map((entry) => String(entry || "").split(":")[0].trim().toLowerCase())
      .filter((name) => /^[a-z0-9_-]{1,40}$/.test(name)),
  )].slice(0, 12);
  const searxng = {};
  for (const key of ["requestCount","retryCount","successfulResponseCount","emptyResponseCount","failedResponseCount","transientHttpFailureCount","timeoutCount","malformedResponseCount","totalLatencyMs","maxLatencyMs","rawResultCount","rejectedNonPostUrlCount","missingTitleCount","allowedPostUrlCount"]) {
    searxng[key] = safeCount(searxngStats[key]);
  }
  searxng.engineCounts = engineCounts;
  searxng.unresponsiveEngines = unresponsiveEngines;
  const queries = Array.isArray(queryDiagnostics) ? queryDiagnostics.slice(0, 100).map((item) => ({
    provider: /^[a-z0-9_]{2,64}$/.test(String(item?.provider || "")) ? String(item.provider) : "unknown",
    query_index: safeCount(item?.query_index),
    returned: safeCount(item?.returned),
    approved_public_posts: safeCount(item?.approvedPublicPosts),
    fresh_public_posts: safeCount(item?.freshPublicPosts),
    qualified_buyer_posts: safeCount(item?.qualifiedBuyerPosts),
    locality_matched_qualified_buyer_posts: safeCount(item?.localityMatchedQualifiedBuyerPosts),
    status: ["success","failed","skipped","cooldown"].includes(item?.status) ? item.status : "unknown"
  })) : [];
  return { searxng, queries };
}
