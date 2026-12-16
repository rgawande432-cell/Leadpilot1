# UrbanLeads AI Engine — Batch 64: Buyer Match and URL Deduplication Hardening

## Scope
Harden the existing public customer-post qualification path. This batch does not widen source permissions, invent leads, scrape contact details, auto-create CRM leads, enable paid APIs, or touch production data.

## Implemented
1. Match category terms as complete Unicode-aware tokens rather than arbitrary substrings.
2. Prevent `car` from matching inside `carpet`.
3. Preserve short product acronyms such as AC and RO.
4. Require every token in a multi-word service/category term.
5. Preserve punctuation-separated matching.
6. Normalize Unicode text to NFC before matching.
7. Preserve Indian-language letters during tokenization.
8. Normalize case consistently for matching.
9. Normalize repeated whitespace.
10. Ignore duplicate category terms after normalization.
11. Reject empty and punctuation-only terms.
12. Reject unsafe object coercion as a term.
13. Handle missing/non-string search text safely.
14. Canonicalize public post hostnames.
15. Remove the optional www hostname prefix.
16. Remove URL fragments from deduplication keys.
17. Remove common analytics/tracking query parameters.
18. Sort retained query parameters for deterministic keys.
19. Preserve meaningful query parameters such as post IDs.
20. Normalize trailing path slashes.
21. Reject unsupported URL protocols from canonical URL keys.
22. Reject URLs containing embedded credentials.
23. Deduplicate URL variants while preserving first-seen order.
24. Preserve the original evidence object and URL unchanged.
25. Keep legacy opaque provider/test identifiers stable when URL parsing is not applicable.
26. Keep public URL allowlist validation upstream; canonicalization is not a replacement for source policy.
27. Add deterministic regression tests for false-positive substring matching.
28. Add deterministic regression tests for URL canonicalization and evidence immutability.

## Validation
- Added 28 regression tests to the existing public-intent qualification suite.
- GitHub Actions run lookup for the latest push commit returned no runs; CI is not yet confirmed.
- Code was checked after write to confirm regex and Unicode tokenization literals were preserved correctly.
- The test suite must pass in CI before this batch is considered verified.

## Safety boundaries
- No production Supabase database/schema/data writes.
- No source enablement or provider credential changes.
- No paid API activation.
- No contact scraping, inference, or outreach.
- No automatic CRM promotion.
- No merge or production deployment.
