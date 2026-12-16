# UrbanLeads public-source feasibility review — 17 Dec 2026

## Why this review exists

The production buyer-post audit found 900 completed runs with zero signals and zero leads. The current SearXNG + Bluesky mix has not produced usable buyer-post yield. A new source should not be added merely because it has an API: it must have a documented public-read path, acceptable terms for commercial lead discovery, sufficient India/local coverage, and a way to verify source-post freshness and URL provenance.

## Candidate source decision matrix

| Candidate | Public-read/search reality | Commercial/operational constraint | Decision |
|---|---|---|---|
| Bluesky AppView | Official docs expose public unauthenticated GET endpoints, including feed search. | Production audit shows zero post results across the audited runs; broadened queries still need empirical proof. | Keep enabled, but treat as zero-yield until measured otherwise. |
| Mastodon | `GET /api/v2/search` is instance-specific. Status search depends on the queried server's search backend; full-text search is not available to unauthenticated users. | No single global index; each instance's settings and terms differ. | Do not treat as a universal free search source. Revisit only with a reviewed instance list and authorized access. |
| Reddit | Public content access is subject to Reddit Data API and Responsible Builder policies. | Reddit's current Responsible Builder Policy requires explicit approval before accessing Reddit data and prohibits unapproved commercialization. | Disabled; do not scrape, consume RSS, or call APIs without explicit approval. |
| Lemmy | Official API supports public GET search on production instances. | Search limits are configured per instance. Lemmy.World terms say the service is not intended as a marketing channel for extensive commercial promotion and restrict bot advertising; commercial lead-mining permission is not explicit. India/local buyer-post density is unproven. | Do not integrate until per-instance terms and commercial-use permission are reviewed and India sample yield is demonstrated. |
| Google Custom Search JSON API | 100 free queries/day for existing customers. | Closed to new customers and scheduled for discontinuation on 1 Jan 2027; paid overage exists. | Not a new long-term dependency. Only consider temporary use if the project already has an eligible existing account and usage stays within free quota. |
| SearXNG | Current self-hosted endpoint returns raw web search results. | Production examples contain generic research pages rather than public customer posts; Yahoo parser failures observed. | Keep strict post URL, freshness, and intent gates. Disable broken Yahoo through PR #123 after approval. |
| DuckDuckGo HTML/RSS | Existing diagnostics show parser returned no parseable results and the source is disabled. | Automated HTML access has not been approved for continued use. | Keep disabled. |
| Tavily / Serper / other paid SERP APIs | May return broader web results. | Free quotas are limited; paid credits or billing require explicit approval. | Do not activate or spend credits without approval. |

## Evidence and official references

- Bluesky HTTP API reference: https://endpoints.bsky.app/ and https://docs.bsky.app/docs/api/app-bsky-feed-get-feed
- Mastodon search API: https://docs.joinmastodon.org/methods/search/
- Mastodon full-text search configuration: https://docs.joinmastodon.org/admin/elasticsearch/
- Reddit Data API Terms: https://redditinc.com/policies/data-api-terms
- Reddit Responsible Builder Policy: https://support.reddithelp.com/hc/en-us/articles/42728983564564-Responsible-Builder-Policy
- Lemmy API docs: https://join-lemmy.org/docs/contributors/04-api.html
- Lemmy.World Terms: https://legal.lemmy.world/tos/
- Google Custom Search JSON API lifecycle and pricing: https://developers.google.com/custom-search/v1/overview

## Next source-coverage work, once reliability blockers are cleared

1. Keep strict source allowlisting and public-post URL validation.
2. Add source-specific transport, raw-result, approved-post, fresh-post, and buyer-intent yield metrics.
3. Run a bounded, non-production sample evaluation before enabling any new provider.
4. Reject a source if it requires unauthorized scraping, unapproved commercial use, paid credits, or contact-data inference.
5. Never treat raw search results, articles, news, directories, profiles, or generic pages as buyer leads.
6. Require location evidence, explicit buyer intent, a valid source publication date, deduplication, and owner review before CRM promotion.
7. No automatic outreach; no fabricated leads.

## Current blocker register

- PR #122 latest test corrections need a fresh GitHub Actions run. API-authored commits have not triggered a new workflow run; the earlier run failed before the corrections.
- Vercel preview is READY for the worker/migration code commit `7e59a58`; later test/doc-only commits have no separate preview.
- Cloudflare preview failed for observed commits in PRs #122 and #123. Build logs are behind the authenticated Cloudflare dashboard; no Cloudflare connector is available in this workspace.
- Production migration, historical reconciliation, worker deployment, and Render Yahoo configuration change remain pending explicit approval.

## Safety boundary

This is a source feasibility review only. No provider was activated, no API credit was spent, no production setting or data was changed, and no outreach was sent.
