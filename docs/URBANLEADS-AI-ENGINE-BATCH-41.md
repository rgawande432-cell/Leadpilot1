# UrbanLeads AI Engine — Batch 41

## Scope
Align Opportunity Radar locality evidence with the strict source-post locality gate used by buyer-prospect qualification.

## Implemented
- Added a dedicated pure policy that filters radar inputs using only each public post's title and description.
- Parsed service-area objects are normalized into city/state strings before locality matching.
- Configured city scans no longer use the search query as a substitute for locality evidence in Opportunity Radar.
- Radar classification now receives no query-derived location override.
- Nationwide configurations without configured city constraints retain their existing behavior.
- Added regression coverage for 20 Indian cities, query-only locality false positives, state-only/country-only text, nationwide mode, query metadata exclusion, distinct posts, and input immutability.
- Added the new policy test to the Edge Functions CI workflow.
- No provider, paid API, database schema, CRM promotion, contact extraction, or outreach behavior changed.

## Validation status
- Code and tests committed to the existing feature branch.
- CI is expected to run on the latest branch head; test success is not claimed until GitHub Actions reports it.
- No production deployment or PR merge.

## Why this matters
Opportunity Radar previously had a separate path that could classify using query locality even after buyer qualification had been tightened to require locality in the source post. This batch closes that inconsistency so a query for Pune cannot make a post with no Pune evidence appear to be a Pune opportunity.
