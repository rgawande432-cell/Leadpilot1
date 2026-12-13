# UrbanLeads AI Engine — 100-item Batch 28

## Implemented (20 checks)
1. SearXNG platform-balanced search now selects a single location target per scan.
2. Location target selection rotates deterministically across scans.
3. Each selected scan keeps the approved host mix.
4. Search selection remains capped by the requested host count.
5. Empty query lists return no selections.
6. Non-array query input is safely handled.
7. Duplicate query selection is covered.
8. Site-restricted query policy is retained.
9. Same seed produces stable selection.
10. Different location seed changes selection.
11. Single-location search retains its configured target.
12. Multi-location rotation cycles through targets.
13. Hindi construction intent survives rotation.
14. Marathi construction intent survives rotation.
15. All four approved social hosts remain represented.
16. Zero host limit is respected.
17. Negative seeds are handled.
18. Decimal seeds are handled.
19. Query lists without location prefixes remain selectable.
20. Buyer-noise exclusions remain present after rotation.

## Why this matters
The previous balanced selector could choose the same first configured locality for all platform lanes in a scan, leaving other configured locations under-covered. It now keeps the four platform requests focused on one locality and rotates the locality on subsequent scans.

## Boundaries
- This improves query allocation only; it does not create more source data or guarantee provider coverage.
- Provider credentials/connectivity and source terms remain unchanged.
- No database migration, live external search, CRM lead creation, contact inference, outreach, paid API, merge, or production deployment.
- 20 implemented / 80 planned.
