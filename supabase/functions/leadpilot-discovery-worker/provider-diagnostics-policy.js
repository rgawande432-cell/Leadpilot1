const safeCount = (value) => Math.max(0, Math.min(10000, Math.floor(Number.isFinite(Number(value)) ? Number(value) : 0)));
/** @param {{searxngStats?: Record<string, any>, queryDiagnostics?: Array<Record<string, any>>}} [input] */
export function sanitizeProviderDiagnostics({ searxngStats = {}, queryDiagnostics = [] } = {}) {
  const engineCounts = {};
  if (searxngStats.engineCounts && typeof searxngStats.engineCounts === "object" && !Array.isArray(searxngStats.engineCounts)) {
    for (const [key, value] of Object.entries(searxngStats.engineCounts).slice(0, 20)) {
      if (/^[a-z0-9_-]{1,40}$/i.test(key)) engineCounts[key] = safeCount(value);
    }
  }
  const searxng = {};
  for (const key of ["requestCount","retryCount","successfulResponseCount","emptyResponseCount","failedResponseCount","transientHttpFailureCount","timeoutCount","malformedResponseCount","totalLatencyMs","maxLatencyMs","rawResultCount","rejectedNonPostUrlCount","missingTitleCount","allowedPostUrlCount"]) {
    searxng[key] = safeCount(searxngStats[key]);
  }
  searxng.engineCounts = engineCounts;
  const sanitizeDomainCounts = (counts) => {
    const safe = {};
    if (!counts || typeof counts !== "object" || Array.isArray(counts)) return safe;
    for (const [domain, value] of Object.entries(counts).slice(0, 30)) {
      const normalized = String(domain || "").toLowerCase().replace(/^www\\./, "");
      if (normalized.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))*$/.test(normalized)) {
        safe[normalized] = safeCount(value);
      }
    }
    return safe;
  };
  for (const key of ["publicPostResultCount", "nonPostResearchResultCount"]) {
    searxng[key] = safeCount(searxngStats[key]);
  }
  for (const key of ["resultDomainCounts", "publicPostDomainCounts", "nonPostResearchDomainCounts"]) {
    searxng[key] = sanitizeDomainCounts(searxngStats[key]);
  }
  const queries = Array.isArray(queryDiagnostics) ? queryDiagnostics.slice(0, 100).map((item) => ({
    provider: /^[a-z0-9_]{2,64}$/.test(String(item?.provider || "")) ? String(item.provider) : "unknown",
    returned: safeCount(item?.returned),
    status: ["success","failed","skipped","cooldown"].includes(item?.status) ? item.status : "unknown"
  })) : [];
  return { searxng, queries };
}
