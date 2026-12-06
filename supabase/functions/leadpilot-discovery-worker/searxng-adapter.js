import { isPublicCustomerPostUrl } from "./public-customer-post-policy.js";
const X_SNOWFLAKE_EPOCH_MS = 1288834974657;

export function resolvePublishedDate(item, value) {
  const supplied = String(item?.publishedDate || item?.published_date || "").trim();
  if (supplied) return supplied;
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
    const earliest = Date.UTC(2010, 0, 1);
    if (timestamp < earliest || timestamp > Date.now() + 5 * 60 * 1000) return "";
    return date.toISOString();
  } catch {
    return "";
  }
}


/**
 * Query a self-hosted SearXNG instance for publicly indexed customer-authored posts.
 * SearXNG is only a discovery transport: URLs must still pass the strict post policy,
 * and returned items remain unqualified research until the worker's buyer classifier runs.
 */
export async function searchSearxngCustomerPosts(query, baseUrl, accessToken, fetchImpl = fetch, stats = null) {
  if (!String(query || "").trim()) throw new Error("Search query is required");
  if (!baseUrl) throw new Error("SEARXNG_BASE_URL missing");
  if (!String(accessToken || "").trim()) throw new Error("SEARXNG_ACCESS_TOKEN missing");

  let base;
  try {
    base = new URL(String(baseUrl));
  } catch {
    throw new Error("SEARXNG_BASE_URL must be a valid URL");
  }
  if (base.protocol !== "https:" || base.username || base.password) {
    throw new Error("SEARXNG_BASE_URL must use HTTPS and contain no credentials");
  }

  const endpoint = new URL("/search", base.origin);
  endpoint.searchParams.set("q", String(query).trim().slice(0, 450));
  endpoint.searchParams.set("format", "json");
  endpoint.searchParams.set("categories", "general");
  endpoint.searchParams.set("safesearch", "1");
  endpoint.searchParams.set("language", "all");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 70000);
  try {
    const response = await fetchImpl(endpoint.toString(), {
      method: "GET",
      headers: { Accept: "application/json", Authorization: "Bearer " + String(accessToken).trim(), "User-Agent": "UrbanLeadsAI/1.0 (+https://urbanbuying.com)" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error("SearXNG HTTP " + response.status);
    const data = await response.json();
    if (!Array.isArray(data?.results)) throw new Error("SearXNG response missing results");
    if (stats) stats.rawResultCount = Number(stats.rawResultCount || 0) + data.results.length;

    return data.results
      .map((item) => {
        const url = String(item?.url || "").trim();
        if (!url) { if (stats) stats.rejectedNonPostUrlCount = Number(stats.rejectedNonPostUrlCount || 0) + 1; return null; }
        let host;
        try { host = new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch { if (stats) stats.rejectedNonPostUrlCount = Number(stats.rejectedNonPostUrlCount || 0) + 1; return null; }
        // Facebook, Instagram, Google Business and WhatsApp are explicitly out of this project scope.
        if (host === "facebook.com" || host.endsWith(".facebook.com") || host === "instagram.com" || host.endsWith(".instagram.com")) { if (stats) stats.rejectedNonPostUrlCount = Number(stats.rejectedNonPostUrlCount || 0) + 1; return null; }
        if (!isPublicCustomerPostUrl(url)) { if (stats) stats.rejectedNonPostUrlCount = Number(stats.rejectedNonPostUrlCount || 0) + 1; return null; }
        let parsed;
        try { parsed = new URL(url); } catch { if (stats) stats.rejectedNonPostUrlCount = Number(stats.rejectedNonPostUrlCount || 0) + 1; return null; }
        if (stats) stats.allowedPostUrlCount = Number(stats.allowedPostUrlCount || 0) + 1;
        if (!String(item.title || "").trim() && stats) stats.missingTitleCount = Number(stats.missingTitleCount || 0) + 1;
        return {
          title: String(item.title || "").trim().slice(0, 500),
          url: parsed.href,
          date: resolvePublishedDate(item, parsed.href).slice(0, 100),
          description: String(item.content || item.description || "").trim().slice(0, 4000),
          domain: parsed.hostname.toLowerCase().replace(/^www\./, ""),
          provider: "searxng_self_hosted",
          query: String(query).slice(0, 450),
        };
      })
      .filter((item) => item && item.title)
      .slice(0, 20);
  } finally {
    clearTimeout(timer);
  }
}


/**
 * Fetch publicly indexed SearXNG results for the separate Raw Searches research area.
 * These records are never leads by themselves. The worker stores them as
 * research_unqualified and applies isPublicCustomerPostUrl before buyer qualification.
 */
export async function searchSearxngRawResults(query, baseUrl, accessToken, fetchImpl = fetch, stats = null) {
  if (!String(query || "").trim()) throw new Error("Search query is required");
  if (!baseUrl) throw new Error("SEARXNG_BASE_URL missing");
  if (!String(accessToken || "").trim()) throw new Error("SEARXNG_ACCESS_TOKEN missing");

  let base;
  try { base = new URL(String(baseUrl)); } catch { throw new Error("SEARXNG_BASE_URL must be a valid URL"); }
  if (base.protocol !== "https:" || base.username || base.password) {
    throw new Error("SEARXNG_BASE_URL must use HTTPS and contain no credentials");
  }

  const endpoint = new URL("/search", base.origin);
  endpoint.searchParams.set("q", String(query).trim().slice(0, 450));
  endpoint.searchParams.set("format", "json");
  endpoint.searchParams.set("categories", "general");
  endpoint.searchParams.set("safesearch", "1");
  endpoint.searchParams.set("language", "all");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 70000);
  try {
    const response = await fetchImpl(endpoint.toString(), {
      method: "GET",
      headers: { Accept: "application/json", Authorization: "Bearer " + String(accessToken).trim(), "User-Agent": "UrbanLeadsAI/1.0 (+https://urbanbuying.com)" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error("SearXNG HTTP " + response.status);
    const data = await response.json();
    if (!Array.isArray(data?.results)) throw new Error("SearXNG response missing results");
    if (stats) stats.rawResultCount = Number(stats.rawResultCount || 0) + data.results.length;

    return data.results.map((item) => {
      const rawUrl = String(item?.url || "").trim();
      let parsed;
      try { parsed = new URL(rawUrl); } catch { if (stats) stats.rejectedNonPostUrlCount = Number(stats.rejectedNonPostUrlCount || 0) + 1; return null; }
      if (parsed.protocol !== "https:") { if (stats) stats.rejectedNonPostUrlCount = Number(stats.rejectedNonPostUrlCount || 0) + 1; return null; }
      const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
      if (host === "facebook.com" || host.endsWith(".facebook.com") || host === "instagram.com" || host.endsWith(".instagram.com")) {
        if (stats) stats.rejectedNonPostUrlCount = Number(stats.rejectedNonPostUrlCount || 0) + 1;
        return null;
      }
      const isPost = isPublicCustomerPostUrl(parsed.href);
      if (stats && isPost) stats.allowedPostUrlCount = Number(stats.allowedPostUrlCount || 0) + 1;
      else if (stats) stats.rejectedNonPostUrlCount = Number(stats.rejectedNonPostUrlCount || 0) + 1;
      const title = String(item?.title || "").trim().slice(0, 500);
      if (!title && stats) stats.missingTitleCount = Number(stats.missingTitleCount || 0) + 1;
      const description = String(item?.content || item?.description || "").trim().slice(0, 4000);
      return {
        title: title || description.slice(0, 180) || host,
        url: parsed.href,
        date: resolvePublishedDate(item, parsed.href).slice(0, 100),
        description,
        domain: host,
        provider: "searxng_self_hosted",
        query: String(query).slice(0, 450),
      };
    }).filter(Boolean).slice(0, 20);
  } finally {
    clearTimeout(timer);
  }
}
