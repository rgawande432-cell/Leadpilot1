# UrbanLeads AI Engine — 100-item Batch 31

## Implemented in code
1. Removed the broad `-supplier` exclusion that could suppress buyer requests for suppliers.
2. Removed the broad `-vendor` exclusion that could suppress buyer requests for vendors.
3. Removed the broad `-subcontractor` exclusion so buyers seeking specialist contractors remain searchable.
4. Removed the broad `-hiring` exclusion so hiring a service provider is not treated as job recruitment.
5. Removed the broad `-tender` exclusion so legitimate procurement requests remain searchable.
6. Kept explicit job exclusion via `-jobs`.
7. Added career-page noise exclusion.
8. Added vacancy noise exclusion.
9. Added recruitment noise exclusion.
10. Kept testimonial exclusion.
11. Kept completed-project exclusion.
12. Kept portfolio exclusion.
13. Kept project-update exclusion.
14. Kept inauguration/promotional event exclusion.
15. Added a healthcare intent pack for doctor and clinic searches.
16. Added dentist appointment and diagnostic-test intent phrases.
17. Added physiotherapist intent phrase.
18. Added home-cleaning, deep-cleaning, and pest-control intent phrases.
19. Added real-estate purchase, rental, budget, and property-viewing intent phrases.
20. Added legal, accounting, tax-consulting, event, wedding, packers/movers, and office-shifting intent packs.

## Regression coverage
- Added tests for procurement terms, contractor hiring, tender wording, and job-noise exclusions.
- Added category fixtures for healthcare, diagnostics, cleaning, pest control, property purchase/rent, legal, accounting, events, packers/movers, and office relocation.
- Added locality-preservation, query-length, and four-host balancing checks for the new category packs.

## Boundaries
- Query generation and tests only.
- This does not prove search providers return results, that a result is a genuine buyer, or that a contact is verified.
- Raw results remain research; public posts remain potential buyer signals; no CRM lead is created by this batch.
- No paid provider, database write/migration, outreach, merge, or production deployment was performed.
