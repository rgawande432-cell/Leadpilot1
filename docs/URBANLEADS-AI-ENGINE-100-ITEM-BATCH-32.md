# UrbanLeads AI Engine — 100-item Batch 32

## Buyer-question qualification fix
The classifier already detected recommendation and provider-discovery questions, but its direct-intent gate only admitted explicit purchase wording, supplier-seeking, and procurement requests. As a result, a post could match `questionPattern` yet never become a qualified `question` intent. The gate now admits question-pattern evidence while preserving the existing seller, competitor, editorial, procurement, negation, freshness, category-match, and locality gates.

## Implemented verification coverage
1. Home-cleaning recommendations.
2. Home-cleaning provider discovery.
3. Service-provider selection questions.
4. Furniture-shop recommendations.
5. Dental-clinic recommendations.
6. Doctor recommendations.
7. Rental-apartment recommendations.
8. Lawyer recommendations.
9. Chartered-accountant recommendations.
10. Tax-consultant discovery.
11. Pest-control recommendations.
12. Electrician recommendations.
13. Plumber discovery.
14. Wedding-photographer recommendations.
15. Event-decorator recommendations.
16. Packers-and-movers recommendations.
17. Car-mechanic discovery.
18. Solar-installer recommendations.
19. Beauty-salon recommendations.
20. Family-restaurant recommendations.
21. Seller promotion remains rejected even with recommendation wording.
22. Competitor directories remain rejected.
23. Missing publication date still blocks qualification.
24. Missing source locality evidence still blocks qualification.

## Boundaries
- This is a classifier eligibility fix, not lead creation.
- Recommendation questions remain potential buyer signals, not verified enquiries.
- No name/contact inference, CRM write, outreach, paid API activation, database migration, merge, or production deployment.


## CI follow-up correction

The first CI run exposed four edge cases in the recommendation-question coverage. The classifier was updated to recognize “looking for recommendations”, “please suggest reliable …”, and “would you recommend …” phrasing; service categories containing “event” (such as event decorator/planner/photographer) are no longer rejected as editorial solely because of that word. Question classification now preserves recommendation intent unless the text contains transactional request/quote/budget wording. Added 20 additional local-service regression scenarios. These changes remain potential-signal classification only; they do not create CRM leads or prove live source ingestion. CI must be rerun on the updated head before marking this correction verified.
