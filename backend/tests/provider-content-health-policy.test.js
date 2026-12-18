import test from "node:test";
import assert from "node:assert/strict";
import { evaluateProviderContentHealth } from "../../supabase/functions/leadpilot-discovery-worker/provider-content-health-policy.js";

const evaluate = (overrides = {}) => evaluateProviderContentHealth({
  enabled: true,
  successes: 2,
  failures: 0,
  rawResultCount: 12,
  publicPostCount: 3,
  freshPublicPostCount: 2,
  qualifiedBuyerPostCount: 2,
  ...overrides,
});

test("fresh approved posts make a fully successful provider healthy", () => {
  assert.equal(evaluate().status, "healthy");
});
test("healthy status requires at least one fresh approved post", () => {
  assert.equal(evaluate({ freshPublicPostCount: 0, qualifiedBuyerPostCount: 0 }).status, "degraded");
});
test("profile-only results are degraded rather than healthy", () => {
  const result = evaluate({ publicPostCount: 0, freshPublicPostCount: 0 });
  assert.equal(result.status, "degraded");
  assert.equal(result.reason, "search_results_contained_no_approved_public_posts");
});
test("empty provider responses are degraded when requests succeeded", () => {
  const result = evaluate({ rawResultCount: 0, publicPostCount: 0, freshPublicPostCount: 0 });
  assert.equal(result.status, "degraded");
  assert.equal(result.reason, "provider_reachable_but_returned_no_results");
});
test("stale public posts are not treated as usable yield", () => {
  const result = evaluate({ publicPostCount: 4, freshPublicPostCount: 0 });
  assert.equal(result.status, "degraded");
  assert.equal(result.staleOrUndatedPublicPosts, 4);
});
test("one fresh post is enough to establish content yield", () => {
  assert.equal(evaluate({ publicPostCount: 1, freshPublicPostCount: 1, qualifiedBuyerPostCount: 1 }).status, "healthy");
});
test("partial request failures keep provider degraded despite fresh yield", () => {
  assert.equal(evaluate({ failures: 1 }).status, "degraded");
});
test("disabled provider remains disabled even if stale counters are supplied", () => {
  assert.equal(evaluate({ enabled: false }).status, "disabled");
});
test("cooling provider with no successful request is not connected", () => {
  assert.equal(evaluate({ successes: 0, failures: 0, coolingDown: true }).reason, "provider_cooldown");
});
test("all failed requests produce failed status", () => {
  assert.equal(evaluate({ successes: 0, failures: 2 }).status, "failed");
});
test("no request attempt is not connected", () => {
  assert.equal(evaluate({ successes: 0, failures: 0 }).status, "not_connected");
});
test("fresh count is capped at approved public post count", () => {
  assert.equal(evaluate({ publicPostCount: 2, freshPublicPostCount: 9 }).freshPublicPosts, 2);
});
test("negative counts are normalized to zero", () => {
  const result = evaluate({ rawResultCount: -1, publicPostCount: -2, freshPublicPostCount: -3 });
  assert.equal(result.rawResults, 0);
  assert.equal(result.approvedPublicPosts, 0);
  assert.equal(result.freshPublicPosts, 0);
});
test("fractional counts are normalized to zero", () => {
  assert.equal(evaluate({ successes: 1.5 }).requestSuccesses, 0);
});
test("numeric strings are accepted as safe counters", () => {
  assert.equal(evaluate({ successes: "3" }).requestSuccesses, 3);
});
test("fresh yield is reported independently from raw result volume", () => {
  const result = evaluate({ rawResultCount: 99, publicPostCount: 1, freshPublicPostCount: 1, qualifiedBuyerPostCount: 1 });
  assert.equal(result.rawResults, 99);
  assert.equal(result.approvedPublicPosts, 1);
  assert.equal(result.qualifiedBuyerPosts, 1);\n  assert.equal(result.hasUsableBuyerPostYield, true);
});
test("transport health does not imply buyer-post yield", () => {
  const result = evaluate({ rawResultCount: 79, publicPostCount: 0, freshPublicPostCount: 0, qualifiedBuyerPostCount: 0 });
  assert.equal(result.transportStatus, "healthy");
  assert.equal(result.status, "degraded");
  assert.equal(result.hasUsableBuyerPostYield, false);
});
test("provider with results but no valid post URLs reports explicit reason", () => {
  assert.equal(evaluate({ rawResultCount: 20, publicPostCount: 0 }).reason, "search_results_contained_no_approved_public_posts");
});
test("provider with post URLs but all undated reports stale-or-undated count", () => {
  assert.equal(evaluate({ publicPostCount: 5, freshPublicPostCount: 0 }).staleOrUndatedPublicPosts, 5);
});
test("zero results plus partial failures is degraded when some requests succeeded", () => {
  const result = evaluate({ failures: 1, rawResultCount: 0, publicPostCount: 0, freshPublicPostCount: 0 });
  assert.equal(result.status, "degraded");
  assert.equal(result.reason, "partial_provider_request_failures");
});
test("100-case yield matrix never labels zero-fresh-post runs healthy", () => {
  for (let raw = 0; raw <= 9; raw++) {
    for (let posts = 0; posts <= 5; posts++) {
      const result = evaluate({ rawResultCount: raw, publicPostCount: posts, freshPublicPostCount: 0, qualifiedBuyerPostCount: 0 });
      assert.notEqual(result.status, "healthy", "raw=" + raw + ", posts=" + posts);
    }
  }
});
test("100-case yield matrix labels healthy only when fresh posts exist and requests all succeed", () => {
  for (let fresh = 1; fresh <= 10; fresh++) {
    for (let failures = 0; failures <= 9; failures++) {
      const result = evaluate({ rawResultCount: 20, publicPostCount: fresh, freshPublicPostCount: fresh, qualifiedBuyerPostCount: fresh, failures });
      assert.equal(result.status, failures === 0 ? "healthy" : "degraded");
    }
  }
});

test("fresh public posts without a qualified buyer request stay degraded", () => {
  const result = evaluate({ publicPostCount: 3, freshPublicPostCount: 3, qualifiedBuyerPostCount: 0 });
  assert.equal(result.status, "degraded");
  assert.equal(result.reason, "fresh_public_posts_found_but_none_qualified_as_buyer_requests");
  assert.equal(result.hasUsableBuyerPostYield, false);
});
