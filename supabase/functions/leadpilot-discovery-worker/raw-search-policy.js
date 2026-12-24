const BLOCKED_ADULT_DOMAINS = [
  "pornhub.com",
  "youporn.com",
  "xvideos.com",
  "xnxx.com",
  "xhamster.com",
  "redtube.com",
  "tube8.com",
  "spankbang.com",
  "youjizz.com",
  "eporner.com",
  "xvideos2.com",
];

function isDomainOrSubdomain(host, domain) {
  return host === domain || host.endsWith("." + domain);
}

/**
 * Raw Searches is a research inbox, not a lead list. Keep ordinary public
 * HTTPS research results for review, but never persist obvious adult-content
 * domains returned by noisy metasearch engines.
 */
export function isSafeRawSearchUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:") return false;
    // Search providers are untrusted. Never persist credential-bearing URLs.
    if (url.username || url.password) return false;
    const sensitiveQueryKey = /^(?:access[_-]?token|api[_-]?key|auth(?:orization)?|bearer|credential|email|phone|password|secret|session|signature|token)$/i;
    for (const key of url.searchParams.keys()) if (sensitiveQueryKey.test(key)) return false;
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    return !BLOCKED_ADULT_DOMAINS.some((domain) => isDomainOrSubdomain(host, domain));
  } catch {
    return false;
  }
}
