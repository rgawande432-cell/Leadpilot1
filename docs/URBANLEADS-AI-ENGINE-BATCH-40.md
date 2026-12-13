# UrbanLeads AI Engine — Batch 40

## Scope
Corrected location normalization in the existing category-specific buyer-query expansion module.

## Changes
- Reused the canonical `normalizeSearchArea` function instead of maintaining a second incomplete state/UT exclusion list.
- Normalized each configured area independently for semicolon- and pipe-separated target lists.
- Deduplicated normalized locations before generating provider queries.
- Preserved locality + city coverage while stripping recognized state and country suffixes.
- Corrected whitespace normalization in the Bluesky query builder.
- Added Hindi, Marathi, and Hinglish purchase/service-request phrases across all five category packs for the four existing approved web hosts and Bluesky.
- Preserved all five category phrase packs, four approved web hosts, existing query-length caps, and job/promotional exclusions.
- Added regression coverage for 31 Indian state/UT city examples, duplicate areas, pipe-separated areas, whitespace, state/country suffix handling, regional language coverage, and provider query-length limits.
- No new provider, API, paid service, database migration, CRM promotion, or outreach behavior was introduced.

## Verification
The backend quality workflow already runs `backend/tests/additional-buyer-query-policy.test.js`. Final CI status is recorded against the resulting PR head; local tests are not claimed unless executed in the project runtime.

## Deployment
PR #101 only. No merge or production deployment.
