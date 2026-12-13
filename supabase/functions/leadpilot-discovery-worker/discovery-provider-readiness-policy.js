function isSafeSearchEndpoint(value) {
 if (typeof value !== "string" || !value.trim()) return false;
 try {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return false;
  if (url.port && url.port !== "443") return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host.includes(".") || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return false;
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host) || host.includes(":")) return false;
  if (host === "metadata.google.internal" || host === "169.254.169.254") return false;
  return true;
 } catch { return false; }
}
/** Explain exactly why each public discovery provider is or is not usable. */
export function evaluateDiscoveryProviderReadiness(input = {}) {
 const searx = input.searxng || {}, blue = input.bluesky || {};
 const searxReasons = [], blueskyReasons = [];
 if (searx.enabled !== true) searxReasons.push("source_disabled");
 if (searx.termsReviewed !== true) searxReasons.push("terms_not_reviewed");
 if (searx.vaultError === true) searxReasons.push("credential_lookup_failed");
 if (typeof searx.apiKey !== "string" || searx.apiKey.trim().length < 32) searxReasons.push("credential_missing_or_invalid");
 if (!isSafeSearchEndpoint(searx.endpoint)) searxReasons.push("search_endpoint_not_allowed");
 if (blue.enabled !== true) blueskyReasons.push("source_disabled");
 if (blue.termsReviewed !== true) blueskyReasons.push("terms_not_reviewed");
 const providers = [];
 if (!searxReasons.length) providers.push("searxng_customer_posts");
 if (!blueskyReasons.length) providers.push("bluesky_customer_posts");
 return { ready: providers.length > 0, providers, primaryProvider: providers[0] || "none", searxng: { ready: searxReasons.length === 0, reasons: searxReasons }, bluesky: { ready: blueskyReasons.length === 0, reasons: blueskyReasons }, tavily: { ready: false, reasons: ["paid_provider_disabled_by_free_first_policy"] } };
}