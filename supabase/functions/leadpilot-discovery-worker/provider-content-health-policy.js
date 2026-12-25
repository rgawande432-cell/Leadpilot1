const count = (value) => {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : 0;
};

/**
 * Distinguish provider transport health from useful buyer-post yield.
 * A successful HTTP/API request is not considered healthy discovery when it
 * returns only profiles, stale posts, generic pages, or no approved post URLs.
 */
export function evaluateProviderContentHealth(input = {}) {
  const enabled = input.enabled === true;
  const successes = count(input.successes);
  const failures = count(input.failures);
  const rawResults = count(input.rawResultCount);
  const publicPosts = count(input.publicPostCount);
  const freshPosts = Math.min(publicPosts, count(input.freshPublicPostCount));
  const qualifiedBuyerPosts = Math.min(freshPosts, count(input.qualifiedBuyerPostCount));
  const localityMatchedQualifiedBuyerPosts = Math.min(qualifiedBuyerPosts, count(input.localityMatchedQualifiedPostCount));
  const coolingDown = input.coolingDown === true;

  /** @type {"healthy" | "degraded" | "failed" | "not_connected" | "disabled"} */
  let status = "not_connected";
  let reason = "provider_not_attempted";

  if (!enabled) {
    status = "disabled";
    reason = "provider_disabled";
  } else if (coolingDown && successes === 0) {
    status = "not_connected";
    reason = "provider_cooldown";
  } else if (successes === 0) {
    status = failures > 0 ? "failed" : "not_connected";
    reason = failures > 0 ? "provider_requests_failed" : "provider_not_attempted";
  } else if (failures > 0) {
    status = "degraded";
    reason = "partial_provider_request_failures";
  } else if (qualifiedBuyerPosts > 0) {
    status = "healthy";
    reason = "fresh_qualified_buyer_posts_found";
  } else if (freshPosts > 0) {
    status = "degraded";
    reason = "fresh_public_posts_found_but_none_qualified_as_buyer_requests";
  } else if (publicPosts > 0) {
    status = "degraded";
    reason = "public_posts_found_but_none_fresh";
  } else if (rawResults > 0) {
    status = "degraded";
    reason = "search_results_contained_no_approved_public_posts";
  } else {
    status = "degraded";
    reason = "provider_reachable_but_returned_no_results";
  }

  return {
    status,
    reason,
    transportStatus: successes > 0 ? (failures > 0 ? "degraded" : "healthy") : (failures > 0 ? "failed" : "not_connected"),
    requestSuccesses: successes,
    requestFailures: failures,
    rawResults,
    approvedPublicPosts: publicPosts,
    freshPublicPosts: freshPosts,
    qualifiedBuyerPosts,
    localityMatchedQualifiedBuyerPosts,
    staleOrUndatedPublicPosts: Math.max(0, publicPosts - freshPosts),
    hasUsableBuyerPostYield: qualifiedBuyerPosts > 0,
  };
}
