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


test("exposes bounded search-stage rejection counters", () => { const out=buildDiscoveryRunObservability({...base,searchDiagnostics:{rawResultCount:15,rejectedSocialPlatformCount:2,rejectedIrrelevantCount:4,allowedPostUrlCount:2}}); assert.equal(out.rejection_stages.raw_results,15); assert.equal(out.rejection_stages.rejected_social_platforms,2); assert.equal(out.rejection_stages.irrelevant_results,4); });
test("distinguishes successful zero-result from returned-but-filtered results", () => { const empty=buildDiscoveryRunObservability({...base,providerResults:0,publicPosts:0,searchDiagnostics:{rawResultCount:0}}); const filtered=buildDiscoveryRunObservability({...base,providerResults:8,publicPosts:0,searchDiagnostics:{rawResultCount:8,rejectedNonPostUrlCount:8}}); assert.equal(empty.outcome,"completed_zero_results"); assert.equal(filtered.outcome,"results_rejected_by_post_policy"); assert.equal(filtered.rejection_stages.rejected_non_post_urls,8); });
test("records freshness and qualification reason aggregates", () => { const out=buildDiscoveryRunObservability({...base,sourceDateDiagnostics:{fresh:2,missing:1,invalid:1,stale:4},qualificationRejectionCounts:{seller_promotion:3,score_below_70:2}}); assert.deepEqual(out.rejection_stages.freshness,{fresh:2,missing:1,invalid:1,future:0,stale:4}); assert.deepEqual(out.rejection_stages.qualification_reasons,{seller_promotion:3,score_below_70:2}); });
test("caps malformed, negative, and excessive stage counts", () => { const out=buildDiscoveryRunObservability({...base,searchDiagnostics:{rawResultCount:999999999,rejectedUnsafeDomainCount:-4,missingTitleCount:"bad"},qualificationRejectionCounts:{"bad-key!":9,valid_reason:999999999}}); assert.equal(out.rejection_stages.raw_results,10000); assert.equal(out.rejection_stages.rejected_unsafe_domains,0); assert.equal(out.rejection_stages.missing_titles,0); assert.deepEqual(out.rejection_stages.qualification_reasons,{valid_reason:10000}); });
test("stage diagnostics exclude source content, URLs, and contact details", () => { const out=JSON.stringify(buildDiscoveryRunObservability({...base,searchDiagnostics:{rawResultCount:1,secretQuery:"private query",sourceUrl:"https://private.example"},qualificationRejectionCounts:{seller_promotion:1},providerError:"buyer +919876543210"})); assert.doesNotMatch(out,/private query|private\\.example|9876543210/); });


test("aggregates mixed provider success, failure, and zero-result yield independently", () => { const out=buildDiscoveryRunObservability({...base,queryDiagnostics:[{provider:"searxng_self_hosted",status:"success",returned:5},{provider:"searxng_self_hosted",status:"success",returned:0},{provider:"searxng_self_hosted",status:"failed",returned:0},{provider:"bluesky_public_search",status:"success",returned:2}]}); assert.deepEqual(out.providers.searxng_self_hosted,{attempted:3,succeeded:2,failed:1,empty:1,results:5,status:"degraded"}); assert.deepEqual(out.providers.bluesky_public_search,{attempted:1,succeeded:1,failed:0,empty:0,results:2,status:"healthy"}); });
test("keeps cooldown and skipped providers distinct from attempted requests", () => { const out=buildDiscoveryRunObservability({...base,queryDiagnostics:[{provider:"searxng_self_hosted",status:"cooldown",returned:0},{provider:"bluesky_public_search",status:"skipped",returned:0}]}); assert.equal(out.providers.searxng_self_hosted.status,"cooldown"); assert.equal(out.providers.bluesky_public_search.status,"skipped"); assert.equal(out.provider_queries_attempted,0); });
test("provider aggregation never copies query text, URLs, or raw errors", () => { const out=JSON.stringify(buildDiscoveryRunObservability({...base,queryDiagnostics:[{provider:"searxng_self_hosted",status:"failed",returned:0,query:"private buyer query",url:"https://private.example",error:"token=secret +919876543210"}]})); assert.doesNotMatch(out,/private buyer query|private\\.example|secret|9876543210/); });


test("includes SearXNG HTTP request and retry counters in provider diagnostics", () => { const out=buildDiscoveryRunObservability({...base,searchDiagnostics:{requestCount:5,retryCount:2,successfulResponseCount:3,failedResponseCount:2,emptyResponseCount:1}}); assert.equal(out.providers.searxng_self_hosted.request_count,5); assert.equal(out.providers.searxng_self_hosted.retry_count,2); assert.equal(out.providers.searxng_self_hosted.http_successes,3); assert.equal(out.providers.searxng_self_hosted.http_failures,2); assert.equal(out.providers.searxng_self_hosted.empty_responses,1); });
test("keeps provider status as cooldown when no HTTP request was attempted", () => { const out=buildDiscoveryRunObservability({...base,queryDiagnostics:[{provider:"searxng_self_hosted",status:"cooldown",returned:0}]}); assert.equal(out.providers.searxng_self_hosted.attempted,0); assert.equal(out.providers.searxng_self_hosted.status,"cooldown"); });


test("reports sanitized error categories separately for each provider", () => { const out=buildDiscoveryRunObservability({...base,queryDiagnostics:[{provider:"searxng_self_hosted",status:"failed",returned:0,error:"SearXNG HTTP 429 rate limit"} ,{provider:"bluesky_public_search",status:"failed",returned:0,error:"request timed out"}]}); assert.deepEqual(out.providers.searxng_self_hosted.error_classes,{rate_limited:1}); assert.deepEqual(out.providers.bluesky_public_search.error_classes,{timeout:1}); const safe=JSON.stringify(out.providers); assert.doesNotMatch(safe,/HTTP 429|timed out/); });


import { evaluateB2CDiscoveryEligibility } from "./discovery-b2c-eligibility-policy.js";
test("B2C discovery excludes digital marketing agencies but keeps consumer businesses", () => {
  assert.equal(evaluateB2CDiscoveryEligibility({ business: { business_type: "Digital Marketing" } }).reason, "b2b_service_category");
  assert.equal(evaluateB2CDiscoveryEligibility({ category: "Construction services" }).eligible, true);
  assert.equal(evaluateB2CDiscoveryEligibility({ category: "Footwear shop" }).eligible, true);
});


test("records provider-specific funnel stages independently", () => {
  const out = buildDiscoveryRunObservability({...base, providerFunnel: {
    searxng_self_hosted: {query_attempts:4,raw_results:40,url_deduped_candidates:0,fresh_posts:0,buyer_authored_posts:0,explicit_b2c_intent_posts:0,locality_evidence_posts:0,qualified_candidates:0,rejection_reasons:{not_public_post:40}},
    bluesky_public_search: {query_attempts:6,raw_results:8,url_deduped_candidates:3,fresh_posts:2,buyer_authored_posts:1,explicit_b2c_intent_posts:1,locality_evidence_posts:1,qualified_candidates:0,rejection_reasons:{score_below_70:1}}
  }});
  assert.equal(out.provider_funnel.searxng_self_hosted.query_attempts, 4);
  assert.equal(out.provider_funnel.searxng_self_hosted.raw_results, 40);
  assert.equal(out.provider_funnel.searxng_self_hosted.url_deduped_candidates, 0);
  assert.equal(out.provider_funnel.bluesky_public_search.fresh_posts, 2);
  assert.equal(out.provider_funnel.bluesky_public_search.explicit_b2c_intent_posts, 1);
  assert.equal(out.provider_funnel.bluesky_public_search.rejection_reasons.score_below_70, 1);
});

test("provider funnel telemetry clamps counts and excludes unsafe provider keys and content", () => {
  const out = JSON.stringify(buildDiscoveryRunObservability({...base, providerFunnel: {
    "bad-provider!": {raw_results:99},
    bluesky_public_search: {raw_results:999999,query:"private query",url:"https://private.example",rejection_reasons:{"seller_promotion":4,"bad-key!":8}}
  }}));
  assert.doesNotMatch(out, /bad-provider|private query|private\\.example|bad-key/);
  const parsed = JSON.parse(out);
  assert.equal(parsed.provider_funnel.bluesky_public_search.raw_results, 10000);
  assert.deepEqual(parsed.provider_funnel.bluesky_public_search.rejection_reasons, {seller_promotion:4});
});

test("provider funnel remains empty when no stage data is supplied", () => {
  assert.deepEqual(buildDiscoveryRunObservability(base).provider_funnel, {});
});
