import test from "node:test";
import assert from "node:assert/strict";
import { buildDiscoveryRunObservability } from "./discovery-run-observability-policy.js";

const base = {
  startedAt: "2026-12-12T10:00:00.000Z",
  completedAt: "2026-12-12T10:00:02.500Z",
  queryDiagnostics: [
    { provider: "searxng_self_hosted", status: "success", returned: 3, query: "private query", url: "https://private.example/post/1" },
    { provider: "bluesky_public_search", status: "success", returned: 0 }
  ],
  providerResults: 3, publicPosts: 2, qualifiedCandidates: 1, prospectsCreated: 1, attempt: 2
};

test("records exact elapsed milliseconds for valid timestamps", () => assert.equal(buildDiscoveryRunObservability(base).duration_ms, 2500));
test("rejects negative elapsed duration", () => assert.equal(buildDiscoveryRunObservability({...base, completedAt: "2026-12-12T09:59:59Z"}).duration_ms, null));
test("rejects malformed timestamps", () => assert.equal(buildDiscoveryRunObservability({...base, startedAt: "bad"}).duration_ms, null));
test("counts attempted provider queries", () => assert.equal(buildDiscoveryRunObservability(base).provider_queries_attempted, 2));
test("counts successful provider queries", () => assert.equal(buildDiscoveryRunObservability(base).provider_queries_succeeded, 2));
test("counts empty successful queries separately", () => assert.equal(buildDiscoveryRunObservability(base).provider_queries_empty_success, 1));
test("counts failed provider queries", () => assert.equal(buildDiscoveryRunObservability({...base, queryDiagnostics:[{provider:"searxng_self_hosted",status:"failed"}]}).provider_queries_failed, 1));
test("computes provider failure rate", () => assert.equal(buildDiscoveryRunObservability({...base, queryDiagnostics:[{provider:"x_search",status:"success"},{provider:"x_search",status:"failed"}]}).provider_failure_rate, 0.5));
test("uses null failure rate when no provider was attempted", () => assert.equal(buildDiscoveryRunObservability({...base,queryDiagnostics:[]}).provider_failure_rate, null));
test("classifies zero provider attempts", () => assert.equal(buildDiscoveryRunObservability({...base,queryDiagnostics:[]}).outcome, "no_provider_attempt"));
test("classifies total provider failure", () => assert.equal(buildDiscoveryRunObservability({...base,queryDiagnostics:[{provider:"x_search",status:"failed"}],providerResults:0}).outcome, "provider_failure"));
test("classifies healthy zero-result runs", () => assert.equal(buildDiscoveryRunObservability({...base,queryDiagnostics:[{provider:"x_search",status:"success",returned:0}],providerResults:0,publicPosts:0}).outcome, "completed_zero_results"));
test("distinguishes post-policy rejections", () => assert.equal(buildDiscoveryRunObservability({...base,publicPosts:0,qualifiedCandidates:0}).outcome, "results_rejected_by_post_policy"));
test("distinguishes unqualified buyer intent", () => assert.equal(buildDiscoveryRunObservability({...base,qualifiedCandidates:0,prospectsCreated:0}).outcome, "posts_found_no_qualified_buyers"));
test("marks candidates pending persistence", () => assert.equal(buildDiscoveryRunObservability({...base,prospectsCreated:0}).outcome, "qualified_candidates_pending_persistence"));
test("marks saved prospects pending verification", () => assert.equal(buildDiscoveryRunObservability(base).outcome, "prospects_pending_verification"));
test("marks retryable queue state", () => assert.equal(buildDiscoveryRunObservability({...base,retryDecision:{retry:true,retryAt:"2026-12-12T10:05:00Z"},queueState:"scheduled"}).outcome, "retry_scheduled"));
test("does not mark retry scheduled when queue state disagrees", () => assert.equal(buildDiscoveryRunObservability({...base,retryDecision:{retry:true,retryAt:"x"},queueState:"terminal"}).outcome, "terminal_failure"));
test("classifies rate limiting without exposing provider error text", () => assert.equal(buildDiscoveryRunObservability({...base,providerError:"HTTP 429 too many requests"}).provider_error_class, "rate_limited"));
test("classifies authorization errors", () => assert.equal(buildDiscoveryRunObservability({...base,providerError:"HTTP 403 forbidden"}).provider_error_class, "auth_or_access"));
test("classifies timeout errors", () => assert.equal(buildDiscoveryRunObservability({...base,providerError:"The operation timed out"}).provider_error_class, "timeout"));
test("classifies network errors", () => assert.equal(buildDiscoveryRunObservability({...base,providerError:"connection reset by peer"}).provider_error_class, "network"));
test("classifies empty or blocked responses", () => assert.equal(buildDiscoveryRunObservability({...base,providerError:"Google News returned no RSS feed items"}).provider_error_class, "empty_or_blocked_response"));
test("ignores malformed provider keys", () => assert.deepEqual(buildDiscoveryRunObservability({...base,queryDiagnostics:[{provider:"https://bad.example",status:"success",returned:10}]}).providers, {}));
test("ignores unsafe provider status values", () => assert.equal(buildDiscoveryRunObservability({...base,queryDiagnostics:[{provider:"x_search",status:"success;drop",returned:1}]}).provider_queries_attempted, 0));
test("caps nonsensical provider result counts", () => assert.equal(buildDiscoveryRunObservability({...base,queryDiagnostics:[{provider:"x_search",status:"success",returned:999999999}]}).providers.x_search.results, 10000));
test("normalizes negative counts to zero", () => assert.equal(buildDiscoveryRunObservability({...base,publicPosts:-5}).public_posts_accepted, 0));
test("does not store query text or source URLs", () => {
  const output = JSON.stringify(buildDiscoveryRunObservability(base));
  assert.doesNotMatch(output, /private query|private\.example/);
});
test("does not store raw contact details or provider error messages", () => {
  const output = JSON.stringify(buildDiscoveryRunObservability({...base,providerError:"buyer phone +919876543210"}));
  assert.doesNotMatch(output, /9876543210|buyer phone/);
});
test("always keeps CRM and outreach disabled", () => {
  const output = buildDiscoveryRunObservability(base);
  assert.equal(output.data_safety.creates_crm_lead, false);
  assert.equal(output.data_safety.sends_outreach, false);
});
test("reports no raw query, URL, or contact details", () => {
  const safety = buildDiscoveryRunObservability(base).data_safety;
  assert.equal(safety.includes_query_text, false);
  assert.equal(safety.includes_source_urls, false);
  assert.equal(safety.includes_contact_details, false);
});
test("preserves deterministic attempt count", () => assert.equal(buildDiscoveryRunObservability(base).attempt, 2));
test("computes stable result yield", () => assert.equal(buildDiscoveryRunObservability(base).result_yield_per_query, 1.5));
