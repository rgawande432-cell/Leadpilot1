# Source publication date provenance — Dec 17

## Production audit
The legacy Reddit result in production has an empty `ai_discovery_search_results.published_at`, while its search-result `created_at` is 2026-12-04. The linked legacy signal was assigned `signal_date=2026-12-04`. This row predates the current worker implementation that calls `toSignalDate(item.date)`; the current helper returns null for missing dates and does not use ingestion time.

## Change
- Centralize provider publication date selection in `source-publication-date-policy.js`.
- Accept only explicit provider fields: `date`, `published_at`, `publishedAt`, `publishedDate`.
- Validate each candidate with the existing date policy; reject malformed, impossible, and future dates.
- Never substitute `created_at`, `fetched_at`, or `indexed_at`.
- Use the same helper for Raw Searches and signal persistence inputs, preventing inconsistent date handling.

## Regression coverage
20 tests include the exact legacy Reddit shape (blank provider date plus ingestion timestamp), malformed dates, future dates, provider-field precedence, and deterministic behavior.

## Safety
No production data was edited. No migration, merge, deployment, CRM lead creation, or outreach was performed.
