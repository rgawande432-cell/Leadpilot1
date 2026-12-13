# UrbanLeads AI Engine — Batch 60

## Scope
Strengthen discovery for RO/water purifier, CCTV/security cameras, broadband/fibre internet, interior design/modular kitchen, and appliance repair while preserving the free-first provider policy and manual verification gates.

## Implemented
- Added dedicated public-web query lanes for the five categories, including English, Hindi, and Marathi buying/service requests.
- Connected the category-specific public-web query builder to the SearXNG worker execution path.
- Preserved three balanced approved-host queries and reserved one query slot for a rotating category-specific lane; the combined SearXNG query budget remains four per scan.
- Kept Bluesky execution independent of SearXNG readiness.
- Kept paid Tavily disabled.
- Added a 100-case matrix across five categories, five Indian cities, and four approved public-post hosts.
- Added deterministic output, duplicate, query-length, recruitment-exclusion, location, and provider-routing regression tests.

## Safety boundaries
Search results remain research candidates. Public-post discovery does not infer contact details, buyer identity, consent, or verified intent. Existing freshness, location, qualification, manual contact verification, and CRM promotion controls remain unchanged.

## Verification
CI is required before marking this batch verified. A passing preview or a queued/in-progress workflow is not a test pass. Production deployment and PR merge are not part of this batch.
