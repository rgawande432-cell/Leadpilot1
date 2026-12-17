# UrbanLeads AI Engine — Batch 62: Bluesky Query Recall

## Read-only production evidence

Recent completed scan reports showed:
- SearXNG returned 78 raw results for a Grabclever scan; all 78 were rejected as non-approved public-post URLs.
- The same scan's three Bluesky requests succeeded at the API level but each returned zero posts.
- The scan report recorded zero approved post URLs, zero raw customer posts saved, zero explicit-intent candidates, zero prospects and zero verified leads.
- Source health previously labelled providers healthy based on request success alone. Batch 61 separately corrects that status signal; this batch addresses query recall.

## Root cause addressed

The existing Bluesky query builder put long sentences such as "Pune looking for a digital marketing agency for my business" ahead of short queries. Bluesky search is keyword-based, so requiring a city plus several helper words and a full service phrase can exclude posts that mention the city and category but use different natural language.

## Implementation

- Generate compact city + category queries first.
- Add concise intent variants: city + category, city + need + category, city + looking + category, and city + quote + category.
- Include up to three relevant business terms/services before legacy full-sentence intent phrases.
- Preserve configured target locations and existing query length / syntax limits.
- Keep downstream qualification gates unchanged: approved public-post URL, freshness, explicit buyer intent, service-area evidence, business match, score threshold, manual contact verification and consent before direct enquiry intake.
- Add focused Deno regressions and a 100-case matrix across five categories, five cities and four compact query patterns.

## Safety

- No provider was newly enabled.
- No URL allowlist was widened.
- No paid API was enabled.
- No contact details are inferred.
- No CRM lead is created from search results.
- No database migration, production data write, or manual production scan was performed.
- This increases query recall; it does not guarantee a post exists or create a lead by itself.

## Verification

CI must pass before this batch is considered verified. Production deployment requires separate approval.
