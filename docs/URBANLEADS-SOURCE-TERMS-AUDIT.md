# UrbanLeads Search-Source Terms & Commercial-Use Audit

Updated: 1 December 2026

This is a technical risk review, not legal advice. Source access does not imply a right to automate, store, or use results commercially.

## Provider status

| Provider | Review summary | Production status |
|---|---|---|
| Tavily Search API | Provider's official help confirms customer-facing/commercial SaaS use is permitted, including the free Researcher plan. Search output may be stored; cross-customer cached-output sharing requires Tavily confirmation. Underlying publisher rights remain the customer's responsibility. | **Adapter deployed and catalog enabled; key not connected, so worker makes no Tavily calls yet** |
| Google News RSS search | Endpoint undocumented; commercial automated use permissions not established. | **Suspended** |
| Bing News RSS search | RSS endpoint terms/use scope not confirmed for commercial automated discovery. | **Suspended** |
| DuckDuckGo HTML search | Terms do not grant scraping permission for the HTML search interface. | **Suspended** |
| Reddit/community scraping | Automated third-party indexing permissions not established; direct RSS was throttled/errors. | **Suspended** |
| GDELT Project DOC 2.0 | Open access with attribution reviewed; live DOC API tests timed out/429. | **Disabled/unreliable** |
| Brave Search API | Removed from worker and retired in catalog. | **Retired** |

## Tavily integration implemented
- The owner-facing public-intent search Edge Function was also updated to use Tavily only (v14); the previous Google/Bing RSS fallback has been removed. It returns a clear provider-not-connected status when the key is absent.
- Production worker adapter uses Tavily Search API `POST https://api.tavily.com/search`, basic depth, one query per claimed job, up to 8 results, 12-second timeout.
- Worker checks both the catalog enablement/terms-review flags and server-side `TAVILY_API_KEY`. Without the secret, it records `not_connected` and does not make provider calls.
- Catalog row `tavily_search` is enabled and terms-reviewed; credentials are still absent.
- Free Researcher plan currently lists 1,000 credits/month, no card, and usage hard-stops unless owner enables pay-as-you-go. Search-credit usage should be monitored.
- No customer key is exposed to browser code. No auto-outreach. Public search results remain research candidates—not confirmed enquiries.
- Avoid sharing cached results across businesses unless provider confirms this use; results are stored business-specific.

## Suspended providers
- Google/Bing RSS, DDG HTML, and Reddit/community scraping are not called by the worker.
- GDELT is disabled after unreliable 429/timeouts.
- Brave implementation has been removed.

## Owner action to connect Tavily
1. Create/sign into Tavily and accept its account/platform terms.
2. Generate an API key on the Tavily dashboard. Do not paste the key into this chat or GitHub.
3. Add the key as Supabase Edge Function secret named `TAVILY_API_KEY` in the project's secure secrets UI.
4. After adding the secret, trigger/allow a discovery scan and check provider health/credits. The worker adapter is deployed and catalog-enabled.
5. Keep pay-as-you-go disabled until the owner deliberately approves spending.

## References (provider official)
- Commercial/customer-facing app permission: https://help.tavily.com/articles/5880393096-permitted-use-customer-applications
- Tavily pricing/free Researcher plan: https://www.tavily.com/pricing
- Storage/caching/output retention: https://help.tavily.com/articles/1612400809-storing-caching-retaining-output
- Attribution/third-party rights: https://help.tavily.com/articles/4716869118-attribution-third-party-content-rights
- Tavily terms: https://www.tavily.com/terms
- Google Search machine-generated traffic policy: https://developers.google.com/search/docs/essentials/spam-policies
- DuckDuckGo Terms: https://duckduckgo.com/terms
- GDELT Project: https://www.gdeltproject.org/
- Reddit User Agreement: https://www.redditinc.com/policies/user-agreement


## Customer-only discovery policy (2 December 2026)
- News/RSS/article sources are excluded from both scheduled and manual buyer discovery: Google News RSS, Bing News RSS and GDELT are not queried, stored, scored, or converted to prospects.
- DuckDuckGo HTML/Lite and Reddit RSS/search results are also excluded because automated-use permission and source terms were not established in this audit.
- The only search adapter retained for this customer-only path is Tavily basic search, whose customer-facing commercial use was reviewed above. Queries are restricted to public community/social post URL patterns (public Facebook group posts, LinkedIn posts, X posts, Instagram posts and Quora Q&A pages); all other result URLs are discarded.
- A post must also pass customer-role, buying-intent, business-term, explicit target-area, freshness and seller/procurement exclusion checks before it can become a pending buyer signal. No contact details are scraped or inferred, and no automatic outreach occurs.
- Tavily's free Researcher allowance is shared across businesses. The worker and manual search endpoint enforce a maximum of one basic query per hour globally (approximately 720 queries per 30-day month) to stay within the stated 1,000-credit allowance. If the usage check fails, search is paused rather than bypassing the limit.
- The Tavily source remains disabled in the live catalog until the owner deliberately enables the reviewed source and adds the secure TAVILY_API_KEY. No live configuration was changed as part of this branch work.
- Public social posts are potential buyer signals, not confirmed enquiries. A CRM enquiry requires the customer's explicit consent through a business-owned enquiry channel; a verified public post may be saved as a prospect for owner review, with contact fields left blank until independently verified.


## Free-first provider resolution — 18 December 2026

The current free-first implementation and live catalog were rechecked on 18 December 2026.

| Provider | Current role | Live catalog / worker status |
|---|---|---|
| Self-hosted SearXNG on Render Free | Primary broad-web discovery fallback replacing DuckDuckGo HTML scraping. It returns raw search results; only allowed public customer-post URLs can proceed to buyer qualification. | Enabled; source health reported healthy. Render service plan is Free. |
| Bluesky official public search API | Direct public customer-authored post discovery; no API key required. | Enabled; source health reported healthy. |
| Tavily | Not required by the free-first path. | Disabled in the live catalog; no calls should be made. |
| DuckDuckGo HTML scraping | Not used. | Disabled. |
| Google News RSS | Not used for commercial lead discovery. The feed's own copyright text says it is for personal, non-commercial feed-reader use; articles also are not buyer-authored enquiries. | Disabled. |
| Bing News RSS | Not used for commercial lead discovery. The feed's published copyright notice limits use to personal, non-commercial RSS aggregators unless Microsoft grants written permission; articles are not buyer-authored enquiries. | Disabled. |
| Reddit/community scraping | Not used without explicit platform permission and review. | Disabled. |

### Why news RSS is not a buyer-lead replacement
News headlines and publisher articles describe events or market activity; they do not establish that an individual consumer is personally asking to buy. They must never be scored as buyer intent, saved as prospects, or inserted into CRM. Google News RSS's stated personal/non-commercial restriction and Bing News RSS's copyright notice also make them unsuitable for UrbanLeads' commercial automated discovery without written permission. News can only be reconsidered as a separate market-research feature after the feed's current terms and reuse rights are verified; it must remain isolated from buyer qualification and CRM.

### Verified operational state
- Live source catalog: SearXNG enabled, Bluesky enabled, Tavily disabled, DuckDuckGo disabled, Google News RSS disabled, Bing News RSS disabled.
- Latest source-health rows observed: SearXNG healthy and Bluesky healthy, both with zero consecutive failures at the check time.
- SearXNG is hosted on Render's Free plan; it is a metasearch fallback, not a guarantee that upstream engines will return results. Upstream rate limits and indexing coverage still apply.
- The replacement avoids automated DuckDuckGo HTML scraping. No paid credits, paid search API, or new subscription is required for this path.
- A healthy provider means the endpoint responded; it does not mean a qualifying buyer post was found. Search results remain unqualified until strict B2C intent, category, location, freshness, deduplication, and consent checks pass.

### References reviewed
- Google News RSS feed use and its personal/non-commercial copyright notice: https://answerline.dev/blog/google-news-rss/
- Bing News RSS copyright notice (quoted from the feed response): https://stackoverflow.com/questions/36321826/are-there-limitations-for-using-the-bing-news-rss-feed/36333777
- Microsoft Bing News Search API documentation (the former API required a subscription key): https://learn.microsoft.com/en-us/bing/search-apis/bing-news-search/how-to/search-for-news
- SearXNG project documentation: https://docs.searxng.org/
