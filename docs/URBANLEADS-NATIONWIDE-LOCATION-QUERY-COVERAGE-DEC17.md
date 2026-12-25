# UrbanLeads nationwide location query coverage — 17 Dec 2026

## Goal

Ensure nationwide India business configurations rotate public-post discovery across multiple Indian cities rather than repeatedly querying one locality. Keep each business's explicit local target areas intact when the configuration is not nationwide.

## Existing policy under regression

The worker's query builder already expands explicit India-wide aliases into a bounded city target list and provides location-balanced query rotation. This batch adds missing regression protection; it does not claim that every city has live social-post inventory or that query execution guarantees buyer leads.

## Batch coverage

- 100 category-by-rotation cases: 10 materially different business categories × 10 deterministic rotation seeds.
- 100 scan-rotation iterations: verify distinct city scope per batch, no repeated city within a batch, buyer-intent phrase retention, and no Reddit/Facebook/Instagram query fallback.
- Additional tests cover public-post host allowlisting, multi-area locality preservation, non-nationwide location preservation, and invalid-input fail-closed behavior.
- The test matrix covers footwear, construction, digital marketing, furniture, plumbing, solar, water purification, CCTV, appliance repair, and interior design.

## Safety invariants

- Query coverage is not a lead. A result must still pass public-post URL validation, source publication-date validation, freshness, explicit buyer-intent qualification, location evidence, deduplication, and owner review.
- No Reddit, Facebook, or Instagram scraping/API calls are introduced.
- No provider is enabled, no API credits are consumed, and no contact details are inferred.
- No automatic outreach or fabricated prospects.
- Existing business-specific local areas are not replaced by India-wide searches unless the business configuration explicitly says India / Pan India / nationwide.

## Verification status

The new regression file is committed on the stacked PR branch. GitHub Actions results are pending until the draft PR workflow runs. No production code has been deployed or merged.
