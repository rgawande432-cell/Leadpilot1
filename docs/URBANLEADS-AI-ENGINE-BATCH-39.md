# UrbanLeads AI Engine — Batch 39

## Focus
Expanded actual discovery query coverage for five local service categories that were under-represented in the existing category-specific search phrases:
1. RO / water purifier installation, servicing and filter replacement.
2. CCTV / security camera installation and maintenance.
3. Home broadband / fibre internet and office connectivity.
4. Interior design and modular kitchen quotations.
5. Washing machine, refrigerator and AC repair.

## Implemented
- Added four distinct first-person buyer-request phrases per category (20 category-specific phrases).
- Added SearXNG web query variants for each already-approved public-post host: LinkedIn posts, X, Quora and Bluesky public profiles.
- Added plain-text Bluesky API query variants without web-search operators.
- Preserved independent configured-location prefixes for multi-city coverage.
- Enforced existing provider query length caps (220 characters for web search, 180 for Bluesky).
- Retained job/recruitment/testimonial/completed-project exclusions.
- Integrated the additional query pool into the existing SearXNG and Bluesky worker flow before existing platform/location rotation and request limits.
- Added automated regression coverage for all 20 phrases, host coverage, city scoping, length limits, query syntax and unrelated-category no-op behavior.
- Added the regression suite to the UrbanLeads quality workflow.

## Safety and scope
No new provider, paid API, credential, or source was enabled. Existing source approval, provider cooldown, URL allowlist, source-location evidence, freshness, buyer-intent qualification, contact verification, consent and CRM gates remain unchanged. No contact extraction, automatic CRM lead creation, outreach, schema migration, production mutation, merge or deployment was performed.

Query coverage is not evidence that real buyer posts exist or that lead volume has increased. Real leads remain dependent on public customer-authored demand being available and passing every existing qualification and verification gate.

## Validation
The new test suite is wired into CI. Batch status is verified only after the latest PR head's required workflows complete successfully.


### Follow-up reliability fixes (December 18, 2026)
- Each discovery run now allocates its four-query SearXNG budget across all four approved public-post hosts (LinkedIn posts, X posts, Quora questions, and Bluesky profile posts), instead of rotating only three hosts and spending the remaining query on a broad unscoped search.
- The broad unscoped query was removed from this limited search budget to reduce irrelevant result volume; qualification, source URL, freshness, locality, and B2C gates remain unchanged.
- Human Intelligence review click handlers are now registered after prospect rows are rendered, so dynamically-created review buttons actually invoke the authenticated evidence-review endpoint.
- Regression tests cover both the four-host query plan and the dynamic Human Intelligence button binding. No production database or deployment was changed.
