# UrbanLeads AI Engine — 100-item Batch 27

## Implemented in this batch (20 checks)
1. SearXNG JSON response content-type validation.
2. Vendor `+json` content types accepted.
3. Missing content type rejected.
4. HTML response rejected.
5. Declared content-length capped at 1 MiB.
6. Streamed response bytes capped at 1 MiB.
7. Oversized response diagnostic counter.
8. Oversized stream cancellation.
9. Malformed JSON rejected.
10. Malformed JSON diagnostic counter.
11. Missing response body rejected.
12. Non-2xx response rejected before parsing.
13. Missing results array rejected.
14. Blank access token rejected before network.
15. Blank query rejected before network.
16. HTTP provider URL rejected before network.
17. Credential-bearing provider URL rejected before network.
18. Provider token not echoed in thrown network errors.
19. Request/status diagnostics preserved.
20. Successful empty-result diagnostics preserved.

## Scope and limitations
- Changes are in the existing SearXNG adapter; no provider activation or live provider request was made.
- This is a response-size and content-type boundary, not DNS/IP egress enforcement or a complete SSRF guarantee.
- Tests are committed; CI status must be checked separately.
- No lead, contact, CRM record, outreach, paid API use, migration, merge, or production deployment is claimed.
- 20 implemented / 80 planned in this 100-item batch.
