# UrbanLeads AI Engine — 100-item Batch 33

## Implemented: multilingual buyer-intent recognition
1. Hinglish "mujhe ... chahiye" demand phrase.
2. Hinglish "ghar banwana hai" construction phrase.
3. Hinglish "kaam karwana hai" service phrase.
4. Hinglish service booking phrase.
5. Hinglish rate/price request.
6. Hinglish quotation request.
7. Hinglish supplier requirement.
8. Hinglish recommendation question.
9. Hinglish provider-location question.
10. Hindi "मुझे ... चाहिए" requirement.
11. Hindi "खरीदना/खरीदनी है" purchase phrase.
12. Hindi home-construction phrase.
13. Hindi service requirement phrase.
14. Hindi booking phrase.
15. Hindi price request.
16. Hindi quotation request.
17. Hindi recommendation question.
18. Hindi provider discovery question.
19. Marathi "मला ... हवे/हवी/पाहिजे" requirement.
20. Marathi home-construction phrase.
21. Marathi service requirement phrase.
22. Marathi price question.
23. Marathi quotation request.
24. Marathi recommendation question.
25. Marathi provider discovery question.
26. Localized negation suppresses demand.
27. Already-completed purchase/work suppresses demand.
28. Existing seller-promotion exclusion remains active.
29. Competitor-directory exclusion remains active.
30. Publication-date and source-locality gates remain mandatory.

## Regression coverage
Added 28 deterministic Deno test cases across Hinglish, Hindi, and Marathi positive and negative examples. Tests verify category phrase matching, buyer role, intent type, freshness, locality, and seller/directory exclusions.

## Safety and scope
These are public-post potential-signal classification improvements only. No personal identity or contact details are inferred, no CRM lead is created, and no outreach is sent. No paid provider, schema migration, merge, or production deployment.
