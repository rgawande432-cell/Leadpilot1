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
