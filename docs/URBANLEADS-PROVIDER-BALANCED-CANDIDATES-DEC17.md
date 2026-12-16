# Provider-balanced public-post candidate processing — 17 Dec 2026

## Read-only production audit
- Last 7 days: 928 raw search rows, 364 approved public-post URLs, 0 fresh buyer prospects created.
- X had 258 search rows; 104 contained publication timestamps and 8 timestamps fell inside the 21-day freshness window.
- LinkedIn domains accounted for 565 rows; real-estate listing and developer domains also appeared frequently, with no publication timestamps.
- Every stored search row remains classified as research_unqualified.

## Code change
- The worker previously deduplicated candidates and then selected the first 60 in provider arrival order.
- This could let a high-volume early provider consume the entire bounded processing batch and exclude fresh candidates from later providers.
- Add deterministic round-robin selection across provider buckets after the existing approved-URL validation and deduplication.
- Preserve order within each provider and retain the existing maximum of 60 candidates.

## Safety invariants
- No URL eligibility, buyer intent, category relevance, location, freshness, score, AI, contact verification, CRM, consent, or outreach gate is weakened.
- The helper only changes ordering among already-approved, deduplicated candidates.
- No new provider, paid API, schema migration, production write, merge, or deployment.
