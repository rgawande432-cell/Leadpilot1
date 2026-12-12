# UrbanLeads AI Engine — 100-item Batch 25

Scope: make source publication dates safe at the final signal-write boundary. The worker no longer directly calls `new Date(sourceDate).toISOString()` when persisting a signal; the helper rejects missing, malformed, impossible, non-string and future dates and does not substitute crawl time.

## Implemented
- [x] Centralize source publication-date normalization before database writes.
- [x] Return null for missing publication dates instead of inventing crawl dates.
- [x] Reject whitespace-only publication dates.
- [x] Reject malformed publication timestamps.
- [x] Reject impossible calendar dates such as February 31.
- [x] Reject future publication timestamps.
- [x] Accept valid ISO timestamps.
- [x] Accept valid date-only publication values.
- [x] Normalize timezone offsets to UTC calendar dates.
- [x] Emit database-compatible YYYY-MM-DD values.
- [x] Reject non-string timestamp inputs.
- [x] Reject numeric epoch inputs from loosely typed provider payloads.
- [x] Reject boolean timestamp inputs.
- [x] Preserve the original source publication date semantics.
- [x] Keep crawl time separate from publication time.
- [x] Add regression coverage for null and undefined dates.
- [x] Add regression coverage for timezone boundary rollover.
- [x] Add regression coverage for current-date boundary.
- [x] Add regression coverage for stable deterministic output.
- [x] Wire safe date normalization into qualified signal persistence.

## Planned — not implemented
- [ ] 21. Resolve endpoint DNS and reject private IPv4 destinations.
- [ ] 22. Reject loopback, link-local, multicast and reserved IPv4 destinations.
- [ ] 23. Reject private and reserved IPv6 destinations.
- [ ] 24. Revalidate DNS answers immediately before outbound request.
- [ ] 25. Pin DNS results for the request to mitigate rebinding.
- [ ] 26. Add infrastructure-level outbound egress allowlist.
- [ ] 27. Limit provider response body size before JSON parsing.
- [ ] 28. Validate provider content-type before parsing.
- [ ] 29. Add bounded streaming response reader.
- [ ] 30. Add configurable provider timeout.
- [ ] 31. Add concurrency limit for provider requests.
- [ ] 32. Add per-business provider request budgets.
- [ ] 33. Add provider circuit breaker.
- [ ] 34. Parse retry-after and apply bounded backoff.
- [ ] 35. Add provider response-size metrics.
- [ ] 36. Add source freshness SLA monitoring.
- [ ] 37. Add provider outage alerts.
- [ ] 38. Add owner-facing provider health panel.
- [ ] 39. Add source readiness history.
- [ ] 40. Add zero-result query metrics.
- [ ] 41. Add relevance rejection metrics by query and category.
- [ ] 42. Add qualified prospect yield metrics by state.
- [ ] 43. Add India state coverage dashboard.
- [ ] 44. Add category coverage dashboard.
- [ ] 45. Add language coverage diagnostics.
- [ ] 46. Add contact verification completion metrics.
- [ ] 47. Add buyer enquiry conversion attribution.
- [ ] 48. Add durable database promotion idempotency.
- [ ] 49. Add authenticated owner CRM promotion action.
- [ ] 50. Add append-only promotion audit events.
- [ ] 51. Add tenant-isolation tests for promotion.
- [ ] 52. Add consent-revocation race tests.
- [ ] 53. Add suppression race tests.
- [ ] 54. Add CI gate preventing paid API activation.
- [ ] 55. Add CI gate preventing automatic outreach.
- [ ] 56. Add CI gate preventing unverified CRM creation.
- [ ] 57. Add PII-safe provider diagnostics.
- [ ] 58. Add provider credential rotation runbook.
- [ ] 59. Add provider configuration audit events.
- [ ] 60. Add staging outbound-egress integration test.
- [ ] 61. Add live provider smoke test with owner approval.
- [ ] 62. Add source terms-review expiry and renewal.
- [ ] 63. Add per-provider error-rate alert thresholds.
- [ ] 64. Add retry queue dead-letter diagnostics.
- [ ] 65. Add duplicate-prospect persistence race tests.
- [ ] 66. Add search freshness policy configuration.
- [ ] 67. Add regional search rotation fairness tests.
- [ ] 68. Add business-category synonym coverage tests.
- [ ] 69. Add buyer/seller role confusion regression corpus.
- [ ] 70. Add production rollout and rollback checklist.

## Validation
- Added 20 focused Deno regression tests in `signal-date-policy.test.js`.
- Batch 24 CI completed successfully: backend, inline JavaScript, and final quality checks all passed on the then-current head.
- Batch 25 CI is running and must be rechecked against the latest branch head.
- No database migration, provider activation, paid API usage, CRM creation, outreach, merge, or production deployment.