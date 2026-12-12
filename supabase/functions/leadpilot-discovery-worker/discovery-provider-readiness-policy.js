/** Explain exactly why each public discovery provider is or is not usable. */
export function evaluateDiscoveryProviderReadiness(input = {}) {
 const searx = input.searxng || {}, blue = input.bluesky || {};
 const searxReasons = [], blueskyReasons = [];
 if (searx.enabled !== true) searxReasons.push("source_disabled");
 if (searx.termsReviewed !== true) searxReasons.push("terms_not_reviewed");
 if (searx.vaultError === true) searxReasons.push("credential_lookup_failed");
 if (typeof searx.apiKey !== "string" || searx.apiKey.length < 32) searxReasons.push("credential_missing_or_invalid");
 if (typeof searx.endpoint !== "string" || !/^https:\/\//i.test(searx.endpoint)) searxReasons.push("https_endpoint_required");
 if (blue.enabled !== true) blueskyReasons.push("source_disabled");
 if (blue.termsReviewed !== true) blueskyReasons.push("terms_not_reviewed");
 const providers = [];
 if (!searxReasons.length) providers.push("searxng_customer_posts");
 if (!blueskyReasons.length) providers.push("bluesky_customer_posts");
 return { ready: providers.length > 0, providers, primaryProvider: providers[0] || "none", searxng: { ready: searxReasons.length === 0, reasons: searxReasons }, bluesky: { ready: blueskyReasons.length === 0, reasons: blueskyReasons }, tavily: { ready: false, reasons: ["paid_provider_disabled_by_free_first_policy"] } };
}