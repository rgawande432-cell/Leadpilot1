# UrbanLeads production discovery yield audit

Audit date: 2026-12-05 (UTC)  
Scope: read-only Supabase query of production discovery runs, raw search-result metadata, and source-health rows. No production records were modified.

## Seven-day run totals

- Completed discovery runs: 457
- Failed discovery runs: 98
- Signals found: 4
- Verified CRM leads created: 0
- Latest run timestamp in the query: 2026-12-05 15:55 UTC

These are database totals for the rolling seven-day window, not the lifetime totals shown in the dashboard.

## Provider and result inventory

Raw search-result rows in the rolling seven-day window:
- Google News RSS: 800 rows across 89 runs; this source was later disabled under the customer-only discovery policy.
- Bluesky: 91 rows across 5 runs; latest stored result was 2026-12-02 19:33 UTC.
- SearXNG: 90 rows across 7 runs; latest stored result was 2026-12-05 13:53 UTC.
- Legacy free_multi: 40 rows across 8 runs.
- Legacy Serper: 16 rows across 3 runs.

The latest SearXNG rows included 89 Reddit URLs without publication dates and one LinkedIn URL without a publication date. All were stored as `research_unqualified`; they were not promoted to signals or CRM leads. Source health later reported SearXNG and Bluesky healthy with zero consecutive failures, while news/RSS and DuckDuckGo remained disabled.

## Interpretation

1. The scheduler and providers can be healthy while lead yield remains zero. Health means the request path worked; it does not mean buyer-intent quality is good.
2. The deployed production worker at the time of this audit was still v101 and used the older broad query selection. That explains why a Reddit result appeared in raw SearXNG results despite Reddit being excluded from the new approved-source lane.
3. PR #31 narrows SearXNG query selection to Quora, LinkedIn posts, X, and Bluesky, rotates those lanes, and enforces a URL allowlist before public-post candidates can progress. Reddit, Facebook, and Instagram are excluded; Facebook/Instagram remain deferred pending integration and terms review.
4. Missing, invalid, stale, or future publication dates are rejected by the updated worker. The raw historical rows remain available for audit but must not be treated as buyer leads.
5. No phone/email is inferred from public profile data; public posts remain potential signals only. CRM conversion requires explicit owner review/verification.

## Release validation after PR #31

- Regression tests cover approved HTTPS public-post URLs and reject Reddit, Facebook, Instagram, malformed URLs, non-post pages, and unsafe schemes.
- Latest backend regression workflow #994 passed, including processing-pipeline syntax validation.
- Vercel preview build for the latest PR branch commit is successful.
- Production worker v101 and production database remain unchanged. The PR is not merged or deployed.

## Next quality gates

- Deploy the updated worker to a staging/non-production project first.
- Verify raw search results from each allowed source are correctly normalized and dated.
- Confirm Reddit/Facebook/Instagram results cannot progress beyond raw/unqualified storage.
- Measure qualified buyer signals per 100 search results and verified CRM conversions; do not optimize for raw result volume.
- Only then request production approval.
