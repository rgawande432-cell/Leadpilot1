import { isPublicCustomerPostUrl } from "./public-customer-post-policy.js";

const X_SNOWFLAKE_EPOCH_MS = 1288834974657;

export function resolvePublishedDate(item, value, now = Date.now()) {
  const suppliedCandidates = [item?.publishedDate, item?.published_date, item?.publishedAt, item?.published_at, item?.date];
  for (const candidate of suppliedCandidates) {
    if (typeof candidate === "number" && Number.isFinite(candidate)) {
      const timestamp = candidate < 100000000000 ? candidate * 1000 : candidate;
      if (timestamp >= Date.UTC(2010, 0, 1) && timestamp <= now + 5 * 60 * 1000) return new Date(timestamp).toISOString();
      continue;
    }
    if (typeof candidate !== "string") continue;
    const supplied = candidate.trim();
    if (!supplied) continue;
    const timestamp = Date.parse(supplied);
    if (Number.isFinite(timestamp) && timestamp <= now + 5 * 60 * 1000) return new Date(timestamp).toISOString();
  }
  try {
    const url = new URL(String(value || ""));
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (host !== "x.com" && host !== "twitter.com") return "";
    const match = url.pathname.match(/\/status\/(\d+)/);
    if (!match) return "";
    const snowflake = BigInt(match[1]);
    if (snowflake < (1n << 22n)) return "";
    const timestamp = Number((snowflake >> 22n) + BigInt(X_SNOWFLAKE_EPOCH_MS));
    const date = new Date(timestamp);
    if (!Number.isFinite(timestamp) || Number.isNaN(date.getTime())) return "";
    if (timestamp < Date.UTC(2010, 0, 1) || timestamp > now + 5 * 60 * 1000) return "";
    return date.toISOString();
  } catch {
    return "";
  }
}


const APPROVED_ENGINES = "bing,startpage";
const QUERY_STOP_WORDS = new Set([
  "site","com","posts","profile","looking","need","want","buy","hire","recommend","request","quote","quotation","enquiry","estimate","where","can","find","for","the","and","with","from","near","under","within","please","anyone","best","local","what","who","you","your","are","to","of","in","is","a","an","or","not","looking","need","want","seeking","request","quote","quotation","price","budget","recommend","suggest","hire","buy","purchase","under","within","personal","my"
]);
const UNSAFE_HOST_PATTERN = /(?:^|[.-])(?:porn|xxx|xvideos|xhamster|youporn|pornhub|xnxx|redtube|hentai|adult|bokep|onlyfans)(?:[.-]|$)/i;

function meaningfulQueryTokens(query) {
  const cleaned = String(query || "")
    .replace(/site:[^\s]+/gi, " ")
    .replace(/(^|\s)-[^\s]+/g, " ")
    .replace(/\bOR\b/gi, " ")
    .replace(/[()[\]"]/g, " ");
  return [...new Set(cleaned.toLowerCase().split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length >= 3 && !QUERY_STOP_WORDS.has(token) && !/^\d+$/.test(token)))];
}

function matchesQuerySiteRestriction(query, parsedUrl) {
  const siteToken = String(query || "").split(/\s+/).find((token) => /^site:/i.test(token));
  if (!siteToken) return true;
  const restriction = siteToken.slice(5).toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "");
  const [requiredHost, ...pathParts] = restriction.split("/");
  const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, "");
  if (host !== requiredHost && !host.endsWith("." + requiredHost)) return false;
  const requiredPath = pathParts.length ? "/" + pathParts.join("/") : "";
  return !requiredPath || parsedUrl.pathname.toLowerCase().startsWith(requiredPath.toLowerCase());
}

function bumpEngineDiagnostic(stats, item, metric, host = "") {
  if (!stats) return;
  const engine = String(item?.engine || "unknown").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40) || "unknown";
  const byEngine = stats.resultDiagnosticsByEngine || (stats.resultDiagnosticsByEngine = {});
  if (!byEngine[engine] && Object.keys(byEngine).length >= 12) return;
  const bucket = byEngine[engine] || (byEngine[engine] = {});
  bucket[metric] = Number(bucket[metric] || 0) + 1;
  if (host && metric === "rawResults") {
    const domain = String(host).toLowerCase().replace(/[^a-z0-9.-]/g, "").slice(0, 100);
    const byDomain = stats.resultDiagnosticsByDomain || (stats.resultDiagnosticsByDomain = {});
    if ((byDomain[domain] || Object.keys(byDomain).length < 30) && domain) {
      byDomain[domain] = Number(byDomain[domain] || 0) + 1;
    }
  }
}

function matchesQueryRelevance(query, title, description) {
  const tokens = meaningfulQueryTokens(query);
  if (tokens.length < 2) return false;
  const evidence = (String(title || "") + " " + String(description || "")).toLowerCase();
  return tokens.filter((token) => evidence.includes(token)).length >= 2;
}

function createSearchEndpoint(baseUrl, query) {
  if (!String(query || "").trim()) throw new Error("Search query is required");
  if (!baseUrl) throw new Error("SEARXNG_BASE_URL missing");

  let base;
  try { base = new URL(String(baseUrl)); } catch { throw new Error("SEARXNG_BASE_URL must be a valid URL"); }
  if (base.protocol !== "https:" || base.username || base.password) {
    throw new Error("SEARXNG_BASE_URL must use HTTPS and contain no credentials");
  }

  const endpoint = new URL("/search", base.origin);
  endpoint.searchParams.set("q", String(query).trim().slice(0, 450));
  endpoint.searchParams.set("format", "json");
  endpoint.searchParams.set("categories", "general");
  endpoint.searchParams.set("engines", APPROVED_ENGINES);
  endpoint.searchParams.set("safesearch", "2");
  endpoint.searchParams.set("language", "all");
  return endpoint;
}

const MAX_SEARXNG_RESPONSE_BYTES = 1024 * 1024;

async function readBoundedJson(response, stats = null) {
  const contentType = String(response.headers?.get("content-type") || "").toLowerCase();
  if (!contentType.includes("application/json") && !contentType.includes("+json")) {
    throw new Error("SearXNG response content type is not JSON");
  }
  const declaredLength = Number(response.headers?.get("content-length") || 0);
  if (declaredLength > MAX_SEARXNG_RESPONSE_BYTES) {
    if (stats) stats.oversizedResponseCount = Number(stats.oversizedResponseCount || 0) + 1;
    throw new Error("SearXNG response exceeds 1 MiB limit");
  }
  if (!response.body || typeof response.body.getReader !== "function") {
    throw new Error("SearXNG response body is unavailable");
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_SEARXNG_RESPONSE_BYTES) {
        if (stats) stats.oversizedResponseCount = Number(stats.oversizedResponseCount || 0) + 1;
        try { await reader.cancel(); } catch {}
        throw new Error("SearXNG response exceeds 1 MiB limit");
      }
      chunks.push(value);
    }
  } finally {
    try { reader.releaseLock(); } catch {}
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder().decode(bytes)); }
  catch { if (stats) stats.malformedResponseCount = Number(stats.malformedResponseCount || 0) + 1; throw new Error("SearXNG returned invalid JSON"); }
}

async function requestSearxng(endpoint, accessToken, fetchImpl, stats = null) {
  if (!String(accessToken || "").trim()) throw new Error("SEARXNG_ACCESS_TOKEN missing");
  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 70000);
    const startedAt = Date.now();
    try {
      if (stats) stats.requestCount = Number(stats.requestCount || 0) + 1;
      const response = await fetchImpl(endpoint.toString(), {
        method: "GET",
        redirect: "error",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          Authorization: "Bearer " + String(accessToken).trim(),
          "User-Agent": "UrbanLeadsAI/1.0 (+https://urbanbuying.com)"
        },
        signal: controller.signal,
      });
      if (stats) stats.lastHttpStatus = response.status;
      if (!response.ok) {
        const status = Number(response.status);
        if (stats) {
          stats.failedResponseCount = Number(stats.failedResponseCount || 0) + 1;
          stats.totalLatencyMs = Number(stats.totalLatencyMs || 0) + (Date.now() - startedAt);
          stats.maxLatencyMs = Math.max(Number(stats.maxLatencyMs || 0), Date.now() - startedAt);
          if (status === 429 || status >= 500 && status <= 599) stats.transientHttpFailureCount = Number(stats.transientHttpFailureCount || 0) + 1;
        }
        const retryable = status === 429 || [500, 502, 503, 504].includes(status);
        if (attempt < maxAttempts && retryable) {
          const retryAfterHeader = String(response.headers?.get("retry-after") || "").trim();
          const retryAfterSeconds = Number(retryAfterHeader);
          const retryAfterDate = Date.parse(retryAfterHeader);
          const retryDelay = retryAfterHeader && Number.isFinite(retryAfterSeconds) && retryAfterSeconds >= 0
            ? retryAfterSeconds * 1000
            : retryAfterHeader && Number.isFinite(retryAfterDate)
              ? Math.max(0, retryAfterDate - Date.now())
              : status === 429 ? 1000 : 400;
          // Respect the provider's backoff. Do not retry early when Retry-After
          // exceeds our bounded wait budget; the job-level queue will retry later.
          if (retryDelay <= 5000) {
            if (stats) stats.retryCount = Number(stats.retryCount || 0) + 1;
            await new Promise((resolve) => setTimeout(resolve, retryDelay));
            continue;
          }
        }
        throw new Error("SearXNG HTTP " + status);
      }
      const data = await readBoundedJson(response, stats);
      if (!Array.isArray(data?.results)) {
        if (stats) {
          stats.malformedResponseCount = Number(stats.malformedResponseCount || 0) + 1;
        }
        throw new Error("SearXNG response missing results");
      }
      if (stats) {
        stats.successfulResponseCount = Number(stats.successfulResponseCount || 0) + 1;
        if (data.results.length === 0) stats.emptyResponseCount = Number(stats.emptyResponseCount || 0) + 1;
        stats.lastSuccessAt = new Date().toISOString();
        stats.totalLatencyMs = Number(stats.totalLatencyMs || 0) + (Date.now() - startedAt);
        stats.maxLatencyMs = Math.max(Number(stats.maxLatencyMs || 0), Date.now() - startedAt);
        stats.enginesRequested = APPROVED_ENGINES.split(",");
        stats.safeSearchLevel = 2;
        stats.engineCounts = stats.engineCounts || {};
        // Explicit zero counts distinguish a healthy empty engine from an unqueried engine.
        for (const engine of APPROVED_ENGINES.split(",")) {
          stats.engineCounts[engine] = Number(stats.engineCounts[engine] || 0);
        }
        for (const item of data.results) {
          const engine = String(item?.engine || "unknown").toLowerCase();
          stats.engineCounts[engine] = Number(stats.engineCounts[engine] || 0) + 1;
        }
        const unresponsive = Array.isArray(data?.unresponsive_engines) ? data.unresponsive_engines.map((item) => {
          if (Array.isArray(item)) return String(item[0] || "unknown") + ": " + String(item[1] || "unresponsive");
          if (item && typeof item === "object") return String(item.name || item.engine || "unknown") + ": " + String(item.error || item.message || "unresponsive");
          return String(item);
        }) : [];
        stats.unresponsiveEngines = [...new Set([...(stats.unresponsiveEngines || []), ...unresponsive])].slice(0, 12);
      }
      return data.results;
    } catch (error) {
      const message = String(error?.message || error);
      const networkFailure = /fetch failed|network|connection reset|connection refused|socket/i.test(message);
      if (stats && !message.startsWith("SearXNG HTTP ")) {
        stats.failedResponseCount = Number(stats.failedResponseCount || 0) + 1;
        stats.totalLatencyMs = Number(stats.totalLatencyMs || 0) + (Date.now() - startedAt);
        stats.maxLatencyMs = Math.max(Number(stats.maxLatencyMs || 0), Date.now() - startedAt);
        if (message.toLowerCase().includes("abort") || message.toLowerCase().includes("timeout")) stats.timeoutCount = Number(stats.timeoutCount || 0) + 1;
      }
      if (attempt < maxAttempts && networkFailure) {
        if (stats) stats.retryCount = Number(stats.retryCount || 0) + 1;
        await new Promise((resolve) => setTimeout(resolve, 400));
        continue;
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("SearXNG request attempts exhausted");
}

/**
 * Query a self-hosted SearXNG instance for publicly indexed customer-authored posts.
 * URLs must still pass the strict post policy and buyer-intent checks.
 */
export async function searchSearxngCustomerPosts(query, baseUrl, accessToken, fetchImpl = fetch, stats = null) {
  const endpoint = createSearchEndpoint(baseUrl, query);
  const results = await requestSearxng(endpoint, accessToken, fetchImpl, stats);
  if (stats) stats.rawResultCount = Number(stats.rawResultCount || 0) + results.length;

  return results.map((item) => {
    const url = String(item?.url || "").trim();
    if (!url) {
      if (stats) stats.rejectedNonPostUrlCount = Number(stats.rejectedNonPostUrlCount || 0) + 1;
      return null;
    }
    let parsed;
    try { parsed = new URL(url); } catch {
      if (stats) stats.rejectedNonPostUrlCount = Number(stats.rejectedNonPostUrlCount || 0) + 1;
      return null;
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (!matchesQuerySiteRestriction(query, parsed)) {
      if (stats) stats.rejectedIrrelevantCount = Number(stats.rejectedIrrelevantCount || 0) + 1;
      return null;
    }
    if (parsed.protocol !== "https:" || host === "facebook.com" || host.endsWith(".facebook.com") || host === "instagram.com" || host.endsWith(".instagram.com") || UNSAFE_HOST_PATTERN.test(host) || !isPublicCustomerPostUrl(parsed.href)) {
      if (stats) stats.rejectedNonPostUrlCount = Number(stats.rejectedNonPostUrlCount || 0) + 1;
      return null;
    }
    const title = String(item?.title || "").trim().slice(0, 500);
    const description = String(item?.content || item?.description || "").trim().slice(0, 4000);
    if (!title) {
      if (stats) stats.missingTitleCount = Number(stats.missingTitleCount || 0) + 1;
      return null;
    }
    if (!matchesQueryRelevance(query, title, description)) {
      if (stats) stats.rejectedIrrelevantCount = Number(stats.rejectedIrrelevantCount || 0) + 1;
      return null;
    }
    if (stats) stats.allowedPostUrlCount = Number(stats.allowedPostUrlCount || 0) + 1;
    return {
      title,
      url: parsed.href,
      date: resolvePublishedDate(item, parsed.href),
      description,
      domain: host,
      provider: "searxng_self_hosted",
      query: String(query).slice(0, 450),
    };
  }).filter(Boolean).slice(0, 20);
}

/**
 * Store relevant public search pages as Raw Searches only.
 * Results remain research_unqualified and are never leads by themselves.
 */
export async function searchSearxngRawResults(query, baseUrl, accessToken, fetchImpl = fetch, stats = null) {
  const endpoint = createSearchEndpoint(baseUrl, query);
  const results = await requestSearxng(endpoint, accessToken, fetchImpl, stats);
  if (stats) stats.rawResultCount = Number(stats.rawResultCount || 0) + results.length;

  return results.map((item) => {
    const rawUrl = String(item?.url || "").trim();
    bumpEngineDiagnostic(stats, item, "rawResults", (() => { try { return new URL(rawUrl).hostname; } catch { return ""; } })());
    bumpEngineDiagnostic(stats, item, "rawResults");
    let parsed;
    try { parsed = new URL(rawUrl); } catch {
      bumpEngineDiagnostic(stats, item, "invalidUrl");
      if (stats) stats.rejectedNonPostUrlCount = Number(stats.rejectedNonPostUrlCount || 0) + 1;
      return null;
    }
    if (parsed.protocol !== "https:") {
      bumpEngineDiagnostic(stats, item, "nonHttpsUrl", parsed.hostname);
      if (stats) stats.rejectedNonPostUrlCount = Number(stats.rejectedNonPostUrlCount || 0) + 1;
      return null;
    }

    if (isPublicCustomerPostUrl(parsed.href) && !matchesQuerySiteRestriction(query, parsed)) {
      bumpEngineDiagnostic(stats, item, "siteRestrictionRejected", parsed.hostname);
      if (stats) stats.rejectedIrrelevantCount = Number(stats.rejectedIrrelevantCount || 0) + 1;
      return null;
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const isPost = isPublicCustomerPostUrl(parsed.href);
    if (stats) {
      if (isPost) { stats.publicPostResultCount = Number(stats.publicPostResultCount || 0) + 1; bumpEngineDiagnostic(stats, item, "publicPostUrls", host); }
      else {
        stats.nonPostResearchResultCount = Number(stats.nonPostResearchResultCount || 0) + 1;
        bumpEngineDiagnostic(stats, item, "nonPostResearchUrls", host);
        // Retain the legacy counter for existing dashboards; this is research-only,
        // not necessarily a discarded result.
        stats.rejectedNonPostUrlCount = Number(stats.rejectedNonPostUrlCount || 0) + 1;
      }
    }
    if (host === "facebook.com" || host.endsWith(".facebook.com") || host === "instagram.com" || host.endsWith(".instagram.com")) {
      bumpEngineDiagnostic(stats, item, "socialPlatformRejected", host);
      if (stats) stats.rejectedSocialPlatformCount = Number(stats.rejectedSocialPlatformCount || 0) + 1;
      return null;
    }
    if (UNSAFE_HOST_PATTERN.test(host)) {
      bumpEngineDiagnostic(stats, item, "unsafeDomainRejected", host);
      if (stats) stats.rejectedUnsafeDomainCount = Number(stats.rejectedUnsafeDomainCount || 0) + 1;
      return null;
    }

    const title = String(item?.title || "").trim().slice(0, 500);
    const description = String(item?.content || item?.description || "").trim().slice(0, 4000);
    if (!title && stats) stats.missingTitleCount = Number(stats.missingTitleCount || 0) + 1;
    const displayTitle = title || description.slice(0, 180) || host;
    if (!matchesQueryRelevance(query, displayTitle, description)) {
      bumpEngineDiagnostic(stats, item, "irrelevantRejected", host);
      if (stats) {
        stats.rejectedIrrelevantCount = Number(stats.rejectedIrrelevantCount || 0) + 1;
        const engine = String(item?.engine || "unknown").toLowerCase();
        const domainCounts = stats.rejectedIrrelevantByDomain || (stats.rejectedIrrelevantByDomain = {});
        const engineCounts = stats.rejectedIrrelevantByEngine || (stats.rejectedIrrelevantByEngine = {});
        if (Object.keys(domainCounts).length < 30 || domainCounts[host]) domainCounts[host] = Number(domainCounts[host] || 0) + 1;
        if (Object.keys(engineCounts).length < 10 || engineCounts[engine]) engineCounts[engine] = Number(engineCounts[engine] || 0) + 1;
      }
      return null;
    }
    if (isPost && stats) stats.allowedPostUrlCount = Number(stats.allowedPostUrlCount || 0) + 1;
    const publishedDate = resolvePublishedDate(item, parsed.href);
    bumpEngineDiagnostic(stats, item, isPost ? "approvedPostUrls" : "retainedResearchUrls", host);
    bumpEngineDiagnostic(stats, item, publishedDate ? "publishedDateAvailable" : "publishedDateMissing", host);

    return {
      title: displayTitle,
      url: parsed.href,
      date: resolvePublishedDate(item, parsed.href),
      description,
      domain: host,
      provider: "searxng_self_hosted",
      query: String(query).slice(0, 450),
    };
  }).filter(Boolean).slice(0, 20);
}
