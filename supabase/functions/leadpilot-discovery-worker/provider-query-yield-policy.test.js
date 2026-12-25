import test from "node:test";
import assert from "node:assert/strict";
import { summarizeProviderCandidateYield, summarizeProviderQueryYield } from "./provider-query-yield-policy.js";
import { evaluateProviderContentHealth } from "./provider-content-health-policy.js";

const classify = (item) => ({
  fresh: item.fresh === true,
  areaMatch: item.areaMatch === true,
  qualification: { qualified: item.qualified === true },
});

test("provider source health measures all deduplicated candidates, not the capped enrichment sample", () => {
  const items = [
    ...Array.from({ length: 42 }, (_, index) => ({
      provider: "searxng_self_hosted", fresh: index < 30, qualified: index < 12, areaMatch: index < 8,
    })),
    ...Array.from({ length: 38 }, (_, index) => ({
      provider: "bluesky_public_search", fresh: index < 24, qualified: index < 9, areaMatch: index < 5,
    })),
  ];
  const selectedEnrichmentSample = items.slice(0, 60);
  assert.equal(selectedEnrichmentSample.length, 60);
  const measured = summarizeProviderCandidateYield({
    items,
    rawResultCounts: { searxng_self_hosted: 100, bluesky_public_search: 90 },
    classifyCandidate: classify,
  });
  assert.deepEqual(measured.searxng_self_hosted, {
    rawResultCount: 100, publicPostCount: 42, freshPublicPostCount: 30,
    qualifiedBuyerPostCount: 12, localityMatchedQualifiedPostCount: 8,
  });
  assert.deepEqual(measured.bluesky_public_search, {
    rawResultCount: 90, publicPostCount: 38, freshPublicPostCount: 24,
    qualifiedBuyerPostCount: 9, localityMatchedQualifiedPostCount: 5,
  });
});

test("a shared deduplicated post contributes once to each source provenance", () => {
  const shared = { provider: "searxng_self_hosted", provider_sources: ["searxng_self_hosted", "bluesky_public_search"], fresh: true, qualified: true, areaMatch: true };
  const result = summarizeProviderCandidateYield({
    items: [shared],
    rawResultCounts: { searxng_self_hosted: 4, bluesky_public_search: 3 },
    classifyCandidate: classify,
  });
  assert.equal(result.searxng_self_hosted.publicPostCount, 1);
  assert.equal(result.bluesky_public_search.publicPostCount, 1);
  assert.equal(result.searxng_self_hosted.localityMatchedQualifiedPostCount, 1);
  assert.equal(result.bluesky_public_search.localityMatchedQualifiedPostCount, 1);
});

test("provider yield includes raw-only sources and rejects invalid counts", () => {
  const result = summarizeProviderCandidateYield({
    items: [],
    rawResultCounts: { searxng_self_hosted: 7, invalid: -2 },
  });
  assert.equal(result.searxng_self_hosted.rawResultCount, 7);
  assert.equal(result.invalid.rawResultCount, 0);
});

test("per-query funnel separates raw results, approved posts, freshness, buyer intent and locality", () => {
  const results = [
    { url: "https://bsky.app/profile/a.test/post/1", fresh: true, qualified: true, areaMatch: true },
    { url: "https://bsky.app/profile/a.test/post/2", fresh: true, qualified: true, areaMatch: false },
    { url: "https://example.com/article", fresh: true, qualified: true, areaMatch: true },
    { url: "https://bsky.app/profile/a.test/post/3", fresh: false, qualified: false, areaMatch: false },
  ];
  const result = summarizeProviderQueryYield(results, classify, (url) => String(url).includes("bsky.app/profile/"));
  assert.deepEqual(result, {
    approvedPublicPosts: 3,
    freshPublicPosts: 2,
    qualifiedBuyerPosts: 2,
    localityMatchedQualifiedBuyerPosts: 1,
  });
});

test("per-query metrics fail closed for malformed result lists and classifiers", () => {
  assert.deepEqual(summarizeProviderQueryYield(null), {
    approvedPublicPosts: 0, freshPublicPosts: 0, qualifiedBuyerPosts: 0,
    localityMatchedQualifiedBuyerPosts: 0,
  });
  const result = summarizeProviderQueryYield([{ url: "https://bsky.app/profile/a.test/post/1" }], () => { throw new Error("fixture"); }, () => true);
  assert.equal(result.approvedPublicPosts, 1);
  assert.equal(result.freshPublicPosts, 0);
  assert.equal(result.qualifiedBuyerPosts, 0);
});

test("source-health result exposes locality-matched qualified buyer yield", () => {
  const measured = summarizeProviderCandidateYield({
    items: [
      { provider: "bluesky_public_search", fresh: true, qualified: true, areaMatch: true },
      { provider: "bluesky_public_search", fresh: true, qualified: true, areaMatch: false },
    ],
    classifyCandidate: classify,
  }).bluesky_public_search;
  const health = evaluateProviderContentHealth({
    enabled: true, successes: 2, failures: 0, ...measured,
  });
  assert.equal(health.qualifiedBuyerPosts, 2);
  assert.equal(health.localityMatchedQualifiedBuyerPosts, 1);
});
