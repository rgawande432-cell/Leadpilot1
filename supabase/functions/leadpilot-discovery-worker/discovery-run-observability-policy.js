const SAFE_PROVIDER = /^[a-z0-9_]{2,64}$/;
const finite = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
const safeCount = (value) => Math.max(0, Math.min(10000, Math.floor(finite(value))));
const safeCountMap = (value) => {
  const output = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return output;
  for (const [key, count] of Object.entries(value).slice(0, 40)) {
    if (/^[a-z0-9_]{2,64}$/.test(key)) output[key] = safeCount(count);
  }
  return output;
};
const safeProviderFunnel = (value) => {
  const output = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return output;
  for (const [provider, counts] of Object.entries(value).slice(0, 10)) {
    if (!SAFE_PROVIDER.test(provider) || !counts || typeof counts !== "object" || Array.isArray(counts)) continue;
    output[provider] = {
      query_attempts: safeCount(counts.query_attempts),
      raw_results: safeCount(counts.raw_results),
      url_deduped_candidates: safeCount(counts.url_deduped_candidates),
      fresh_posts: safeCount(counts.fresh_posts),
      buyer_authored_posts: safeCount(counts.buyer_authored_posts),
      explicit_b2c_intent_posts: safeCount(counts.explicit_b2c_intent_posts),
      locality_evidence_posts: safeCount(counts.locality_evidence_posts),
      qualified_candidates: safeCount(counts.qualified_candidates),
      rejection_reasons: safeCountMap(counts.rejection_reasons)
    };
  }
  return output;
};
const validTime = (value) => {
  const parsed = Date.parse(value || "");
  return Number.isFinite(parsed) ? parsed : null;
};
function classifyProviderError(value) {
  const message = String(value || "").toLowerCase();
  if (!message) return "none";
  if (/429|rate.?limit|too many requests/.test(message)) return "rate_limited";
  if (/401|403|unauthori[sz]ed|forbidden|access denied/.test(message)) return "auth_or_access";
  if (/abort|timed? ?out|timeout|deadline/.test(message)) return "timeout";
  if (/connection reset|connection refused|fetch failed|network|socket|dns/.test(message)) return "network";
  if (/no rss|no parseable|empty response|missing results|blocked|consent page/.test(message)) return "empty_or_blocked_response";
  return "provider_error";
}

/**
 * Produces low-PII, deterministic operational telemetry for one discovery job.
 * Query text, URLs, credentials, contact details and raw provider errors are omitted.
 */
export function buildDiscoveryRunObservability(input = {}) {
  const diagnostics = Array.isArray(input.queryDiagnostics) ? input.queryDiagnostics : [];
  const byProvider = {};
  let succeeded = 0, failed = 0, empty = 0, returned = 0;
  for (const item of diagnostics) {
    const key = String(item?.provider || "").toLowerCase();
    if (!SAFE_PROVIDER.test(key)) continue;
    const status = ["success", "failed", "skipped", "cooldown"].includes(item?.status) ? item.status : "unknown";
    const bucket = byProvider[key] || (byProvider[key] = { attempted: 0, succeeded: 0, failed: 0, empty: 0, results: 0, status: "not_attempted" });
    if (status === "success" || status === "failed") bucket.attempted++;
    if (status === "success") { bucket.succeeded++; succeeded++; }
    if (status === "failed") { bucket.failed++; failed++; const errorClass = classifyProviderError(item?.error); if (errorClass !== "none") { bucket.error_classes = bucket.error_classes || {}; bucket.error_classes[errorClass] = safeCount((bucket.error_classes[errorClass] || 0) + 1); } }
    const count = Math.max(0, Math.min(10000, Math.floor(finite(item?.returned))));
    bucket.results += count; returned += count;
    if (status === "success" && count === 0) { bucket.empty++; empty++; }
    bucket.status = bucket.succeeded && bucket.failed ? "degraded" : bucket.succeeded ? "healthy" : bucket.failed ? "failed" : status === "cooldown" ? "cooldown" : status === "skipped" ? "skipped" : "not_attempted";
  }
  const searxng = input.searchDiagnostics || {};
  if (searxng.requestCount || searxng.retryCount || searxng.successfulResponseCount || searxng.failedResponseCount || searxng.emptyResponseCount) {
    const bucket = byProvider.searxng_self_hosted || (byProvider.searxng_self_hosted = { attempted: 0, succeeded: 0, failed: 0, empty: 0, results: 0, status: "not_attempted" });
    bucket.request_count = safeCount(searxng.requestCount);
    bucket.retry_count = safeCount(searxng.retryCount);
    bucket.http_successes = safeCount(searxng.successfulResponseCount);
    bucket.http_failures = safeCount(searxng.failedResponseCount);
    bucket.empty_responses = safeCount(searxng.emptyResponseCount);
    if (!bucket.attempted && bucket.request_count) bucket.status = bucket.http_failures && !bucket.http_successes ? "failed" : bucket.http_failures ? "degraded" : "healthy";
  }
  const started = validTime(input.startedAt), completed = validTime(input.completedAt);
  const durationMs = started !== null && completed !== null && completed >= started ? completed - started : null;
  const retryScheduled = input.retryDecision?.retry === true && input.queueState === "scheduled";
  const providerErrorClass = classifyProviderError(input.providerError);
  const providerResults = Math.max(0, Math.floor(finite(input.providerResults ?? returned)));
  const publicPosts = Math.max(0, Math.floor(finite(input.publicPosts)));
  const qualified = Math.max(0, Math.floor(finite(input.qualifiedCandidates)));
  const prospects = Math.max(0, Math.floor(finite(input.prospectsCreated)));
  const search = input.searchDiagnostics || {};
  const freshness = input.sourceDateDiagnostics || {};
  const rejectionStages = {
    raw_results: safeCount(search.rawResultCount),
    public_post_urls: safeCount(search.publicPostResultCount),
    non_post_research_results: safeCount(search.nonPostResearchResultCount),
    rejected_non_post_urls: safeCount(search.rejectedNonPostUrlCount),
    rejected_social_platforms: safeCount(search.rejectedSocialPlatformCount),
    rejected_unsafe_domains: safeCount(search.rejectedUnsafeDomainCount),
    missing_titles: safeCount(search.missingTitleCount),
    irrelevant_results: safeCount(search.rejectedIrrelevantCount),
    allowed_post_urls: safeCount(search.allowedPostUrlCount),
    duplicate_public_posts: safeCount(input.duplicatePublicPosts),
    rejected_public_post_urls: safeCount(input.rejectedPublicPostUrls),
    location_not_matched: safeCount(input.locationRejected),
    freshness: { fresh: safeCount(freshness.fresh), missing: safeCount(freshness.missing), invalid: safeCount(freshness.invalid), future: safeCount(freshness.future), stale: safeCount(freshness.stale) },
    qualification_reasons: safeCountMap(input.qualificationRejectionCounts)
  };
  let outcome = "completed";
  if (input.errorKind === "worker_exception") outcome = "worker_exception";
  else if (retryScheduled) outcome = "retry_scheduled";
  else if (input.queueState === "terminal") outcome = "terminal_failure";
  else if (succeeded + failed === 0) outcome = "no_provider_attempt";
  else if (failed > 0 && succeeded === 0) outcome = "provider_failure";
  else if (providerResults === 0) outcome = "completed_zero_results";
  else if (publicPosts === 0) outcome = "results_rejected_by_post_policy";
  else if (qualified === 0) outcome = "posts_found_no_qualified_buyers";
  else if (prospects > 0) outcome = "prospects_pending_verification";
  else outcome = "qualified_candidates_pending_persistence";
  return {
    version: 1,
    outcome,
    duration_ms: durationMs,
    attempt: Math.max(0, Math.floor(finite(input.attempt))),
    provider_queries: diagnostics.length,
    provider_queries_attempted: succeeded + failed,
    provider_queries_succeeded: succeeded,
    provider_queries_failed: failed,
    provider_queries_empty_success: empty,
    provider_results_returned: providerResults,
    public_posts_accepted: publicPosts,
    qualified_candidates: qualified,
    prospects_created: prospects,
    rejection_stages: rejectionStages,
    provider_failure_rate: succeeded + failed ? Number((failed / (succeeded + failed)).toFixed(4)) : null,
    result_yield_per_query: succeeded + failed ? Number((providerResults / (succeeded + failed)).toFixed(3)) : null,
    provider_error_class: providerErrorClass,
    providers: byProvider,
    provider_funnel: safeProviderFunnel(input.providerFunnel),
    retry_scheduled: retryScheduled,
    retry_at: retryScheduled && typeof input.retryDecision?.retryAt === "string" ? input.retryDecision.retryAt : null,
    data_safety: { includes_query_text: false, includes_source_urls: false, includes_contact_details: false, creates_crm_lead: false, sends_outreach: false }
  };
}
