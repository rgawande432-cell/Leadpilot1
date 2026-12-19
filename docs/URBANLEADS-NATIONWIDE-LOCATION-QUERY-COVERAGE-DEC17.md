# UrbanLeads nationwide location query coverage — 17 Dec 2026

## Purpose

Preserve the unique research and test-scope notes from the earlier stacked nationwide-coverage pull request while its test implementation is consolidated and validated against the current `main` branch.

## Coverage originally proposed in PR #125

- Nationwide India configurations rotate public-post discovery across multiple Indian cities.
- Explicit local target areas remain intact when a business is not configured for India-wide coverage.
- The original category matrix covered construction services, digital marketing, footwear, furniture, plumbing, solar installation, water purification, CCTV, home appliance repair, and interior design.
- Deterministic rotation checks covered buyer-intent phrase retention, distinct city scopes, and exclusion of Reddit, Facebook, and Instagram query lanes.
- Additional checks covered strict public-post host scoping, multi-area locality preservation, non-nationwide locality preservation, and invalid-input fail-closed behavior.

## Consolidation status

- The earlier PR #125 test file was not copied verbatim because it was based on an older stacked branch and had assertions that were subsequently revised.
- PR #200 contains a refreshed, current-main-based nationwide query coverage regression suite. Its CI has passed all three workflows on commit `5b0987d96bbd14a8826f1ad1f9456684c696394c`.
- PR #200's current category matrix is not identical to the original PR #125 matrix; in particular, this document preserves the earlier digital-marketing coverage intent as historical scope, not as a claim that the refreshed suite tests that category.
- This document is a preservation/audit record. It does not add or enable any search provider, change production query behavior, or assert that query coverage guarantees buyer leads.

## Safety invariants

- Query coverage is not a lead. Results must still pass public-post URL validation, source publication-date validation, freshness, explicit buyer-intent qualification, locality evidence, deduplication, and owner review.
- No Reddit, Facebook, or Instagram scraping/API calls are introduced.
- No provider is enabled and no paid API credits are consumed.
- No contact details are inferred or scraped; no automatic outreach or CRM promotion is introduced.
- Business-specific local areas are not replaced with India-wide searches unless the business configuration explicitly requests nationwide coverage.

## Release boundary

This is documentation-only. No production database, Edge Function, worker, DNS, or deployment configuration is changed. No merge or production deployment is authorized by this pull request.
