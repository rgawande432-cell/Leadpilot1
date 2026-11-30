# UrbanLeads Search-Source Terms & Commercial-Use Audit

Updated: 1 December 2026

This is a technical risk review, not legal advice. Source access does not imply a right to automate, store, or use results commercially.

## Provider status

| Provider | Review summary | Production status |
|---|---|---|
| Google News RSS search | Third-party current guidance reports feed terms are personal/non-commercial and restrict redistribution; endpoint is undocumented. Google Search policies also prohibit automated queries without permission. | **Suspended** |
| Bing News RSS search | RSS endpoint terms/use scope not confirmed for commercial automated lead-discovery. | **Suspended** |
| DuckDuckGo HTML search | DDG Terms say services must be used as authorized and access can be suspended; terms do not grant permission for scraping the HTML search interface. | **Suspended** |
| Reddit | Reddit terms/robots anti-scraping restrictions; direct RSS previously throttled/errored; site-restricted search would still be automated third-party indexing. | **Suspended** |
| GDELT Project DOC 2.0 | Commercial-use open access with attribution reported in provider materials. DOC API timed out in our 20-second live test for multiple business scans; cannot verify reliability. | **Disabled until reachable** |
| Brave Search API | Removed from code and retired in provider catalog. | **Retired** |

## Changes made
- Removed commercial discovery calls to Google/Bing RSS, DDG HTML, and Reddit.
- Enabled a single GDELT DOC request per scan (one job at a time), with 20-second timeout and limited records, for verification.
- GDELT live verification timed out, so its source catalog is now disabled and worker will not repeatedly call it.
- No public search result is treated as a confirmed enquiry; no automatic contact/outreach is permitted.

## Recommended next source
Use a provider with explicit commercial API permission and documented rate limits, ideally with a free tier or owner-approved budget. Examples to evaluate before enabling: licensed search API, an owner-hosted SearXNG instance configured with provider-specific permissions, or directly opted-in social/business channels. Do not enable these until provider terms, retention, and display rights are reviewed.

## References
- Google Search machine-generated traffic policy: https://developers.google.com/search/docs/essentials/spam-policies
- Google News RSS endpoint is undocumented and third-party guides report personal/non-commercial limitations; verify current Google feed notice: https://news.google.com/
- DuckDuckGo Terms: https://duckduckgo.com/terms
- GDELT Project: https://www.gdeltproject.org/
- GDELT DOC API: https://api.gdeltproject.org/api/v2/doc/doc
- Reddit Terms: https://www.redditinc.com/policies/user-agreement

