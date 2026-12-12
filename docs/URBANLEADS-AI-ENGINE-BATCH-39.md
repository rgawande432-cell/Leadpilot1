# UrbanLeads AI Engine — Batch 39

## India-wide Hindi, Marathi and Hinglish buyer-intent query coverage

This batch upgrades the existing free/public post-query builders so discovery is not English-only. It keeps every query tied to a configured city/area and to the business's category or service term.

### Implemented
1. Add Hindi Devanagari first-person need phrasing.
2. Add Hindi price-request phrasing.
3. Add Marathi Devanagari first-person need phrasing.
4. Add Marathi quotation-request phrasing.
5. Add Romanized Hindi / Hinglish need phrasing.
6. Add Romanized Hindi price-request phrasing.
7. Add Romanized Marathi need phrasing.
8. Add Romanized Marathi quotation-request phrasing.
9. Apply regional phrases to targeted SearXNG public-post queries.
10. Apply regional phrases to Bluesky's official public search query builder.
11. Keep the business category/service term inside every regional phrase.
12. Preserve category-specific English intent lanes.
13. Preserve existing construction-specific Hindi/Marathi phrases.
14. Preserve exclusions for jobs, recruitment, testimonials and completed-project posts.
15. Preserve exact configured city/area prefixes.
16. Preserve separate query lanes for each configured target city.
17. Deduplicate repeated phrases and terms.
18. Enforce the existing 220-character SearXNG query cap.
19. Enforce the existing 180-character Bluesky query cap.
20. Keep Bluesky queries free of web-search operators and Boolean syntax.
21. Keep SearXNG host targeting and public-post URL policy unchanged.
22. Keep location evidence checks against the actual source content unchanged.
23. Keep buyer-intent classification and human verification unchanged.
24. Add regression coverage for Hindi, Marathi and Hinglish phrases.
25. Add category coverage for footwear, electronics, plumbing, tuition, furniture, beauty, solar and construction.
26. Add multi-city coverage including metro and tier-two locations.
27. Keep all search on existing approved free/public sources.
28. No paid API activation, schema migration, production mutation or deployment.

### Validation
Backend regression workflow must pass on the latest PR head before this batch is called verified. These are query-coverage improvements, not a claim that real buyer enquiries have already been found.
