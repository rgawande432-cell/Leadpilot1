# UrbanLeads public-source feasibility review — 17 Dec 2026

## Why this review exists

The production buyer-post audit found 900 completed runs with zero signals and zero leads. The current SearXNG + Bluesky mix has not produced usable buyer-post yield. A new source should not be added merely because it has an API: it must have a documented public-read path, acceptable terms for commercial lead discovery, sufficient India/local coverage, and a way to verify source-post freshness and URL provenance.

## Candidate source decision matrix

| Candidate | Public-read/search reality | Commercial/operational constraint | Decision |
|---|---|---|---|
| Bluesky AppView | Official docs expose public GET endpoints, including feed search. | Production audit shows zero post results across audited runs; query broadening still needs empirical proof. | Keep enabled, but treat as zero-yield until measured otherwise. |
| Mastodon | Search is instance-specific; full-text status search depends on each server's search backend and may require authentication. | No single global index; instance settings and terms differ. | Do not treat as a universal free search source. |
| Reddit | Subject to Reddit Data API Terms and Responsible Builder Policy. | Current policy requires explicit approval before accessing Reddit data and restricts unapproved commercial use. | Disabled; no scraping, RSS, or API calls without approval. |
| Lemmy | Official API supports public GET search on production instances. | Search limits are configured per instance. Lemmy.World terms discourage use as a marketing channel and restrict bot advertising; commercial lead-mining permission is not explicit. India/local buyer-post density is unproven. | Do not integrate until terms and commercial-use permission are reviewed and India sample yield is demonstrated. |
| Google Custom Search JSON API | 100 free queries/day for existing customers. | Closed to new customers and scheduled for discontinuation on 1 Jan 2027; paid overage exists. | Not a long-term dependency. Consider only if the project already has an eligible existing account and stays within free quota. |
| SearXNG | Current self-hosted endpoint returns raw web search results. | Production examples contain generic research pages rather than public customer posts; Yahoo parser failures observed. | Keep strict post URL, freshness, and intent gates. Disable broken Yahoo through PR #123 after approval. |
| DuckDuckGo HTML/RSS | Existing diagnostics show no parseable results and the source is disabled. | Automated HTML access has not been approved for continued use. | Keep disabled. |
| Tavily / Serper / paid SERP APIs | May return broader web results. | Free quotas are limited; paid credits or billing require explicit approval. | Do not activate or spend credits without approval. |

## Official references

- Bluesky API: https://docs.bsky.app/docs/api/app-bsky-feed-search-posts
- Mastodon search API: https://docs.joinmastodon.org/methods/search/
- Mastodon full-text search configuration: https://docs.joinmastodon.org/admin/elasticsearch/
- Reddit Data API Terms: https://redditinc.com/policies/data-api-terms
- Reddit Responsible Builder Policy: https://support.reddithelp.com/hc/en-us/articles/42728983564564-Responsible-Builder-Policy
- Lemmy API: https://join-lemmy.org/docs/contributors/04-api.html
- Lemmy.World Terms: https://legal.lemmy.world/tos/
- Google Custom Search API lifecycle/pricing: https://developers.google.com/custom-search/v1/overview

## Next source-coverage work

1. Keep strict source allowlisting and public-post URL validation.
2. Measure transport, raw-result, approved-post, fresh-post, and buyer-intent yield separately.
3. Run a bounded, non-production sample before enabling a new provider.
4. Reject sources requiring unauthorized scraping, unapproved commercial use, paid credits, or contact-data inference.
5. Never treat raw search results, articles, news, directories, profiles, or generic pages as buyer leads.
6. Require location evidence, explicit buyer intent, valid source publication date, deduplication, and owner review before CRM promotion.
7. No automatic outreach; no fabricated leads.

## Current blocker register

- PR #122 latest head `4f6d54bb7a24f0ddac6e15c343583151fb785286` passed GitHub Actions run #2801; Vercel preview is READY. The migration remains unapplied and the worker remains undeployed.
- PR #123 GitHub tests passed and Vercel preview is READY, but Cloudflare Worker Builds checks for both `leadpilot` and `leadpilot1` failed / Not deployed. The check links point to authenticated Cloudflare dashboard build logs; those logs are not accessible through the current GitHub/Render connection.
- Render's active SearXNG gateway service still runs commit `ee15b00fda46349f38165e503a14bd2510cf26a5`, whose settings include Yahoo. Runtime logs through 17 Dec continue to show Yahoo parser selector failures. PR #123 changes only the Git branch; it has not changed the live service.
- Production migration, historical reconciliation, worker deployment, and Render Yahoo configuration deployment remain pending explicit approval.

## Safety boundary

No provider was activated, no API credit was spent, no production data or setting was changed, and no outreach was sent.
