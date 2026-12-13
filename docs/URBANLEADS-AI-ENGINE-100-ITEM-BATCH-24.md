# UrbanLeads AI Engine — 100-item Batch 24

Scope: strengthen the existing SearXNG HTTP request boundary. Redirects are not followed automatically and provider responses are not served from cache. Regression tests verify request construction and fail-closed behavior. DNS/IP validation and network egress controls are explicitly still pending.

## Implemented
- [x] Disable automatic HTTP redirects for SearXNG provider requests.
- [x] Disable cached SearXNG responses with cache no-store.
- [x] Keep requests bound to the configured provider origin.
- [x] Keep the search path fixed to /search rather than accepting user-controlled paths.
- [x] Keep provider credentials in the Authorization header only.
- [x] Verify GET method is used.
- [x] Verify JSON Accept header is sent.
- [x] Verify the UrbanLeads service user-agent is sent.
- [x] Verify the configured provider origin is preserved.
- [x] Verify the fixed /search endpoint path.
- [x] Verify JSON response format is requested.
- [x] Verify safe-search level 2 is requested.
- [x] Verify only approved search engines are requested.
- [x] Verify outgoing query length is capped at 450 characters.
- [x] Verify missing access token fails before network I/O.
- [x] Verify missing query fails before network I/O.
- [x] Verify HTTP base URLs fail before network I/O.
- [x] Verify embedded base-URL credentials are rejected.
- [x] Verify redirects are surfaced as provider failures, not followed.
- [x] Verify redirect failures increment failure diagnostics.

## Planned — not implemented
- [ ] 21. Resolve endpoint DNS records before request and reject private IPv4 ranges.
- [ ] 22. Reject loopback, link-local, multicast and reserved IPv4 destinations.
- [ ] 23. Reject private, loopback, link-local and reserved IPv6 destinations.
- [ ] 24. Revalidate DNS answers immediately before outbound request.
- [ ] 25. Pin DNS results for the request to mitigate rebinding.
- [ ] 26. Add infrastructure-level outbound egress allowlist.
- [ ] 27. Add provider-specific outbound firewall rules.
- [ ] 28. Limit provider response body size before JSON parsing.
- [ ] 29. Validate content-type before parsing provider response.
- [ ] 30. Add bounded streaming response reader.
- [ ] 31. Use a shorter configurable provider timeout.
- [ ] 32. Test timeout cancellation and timer cleanup.
- [ ] 33. Add concurrency limit for provider requests.
- [ ] 34. Add per-business request budgets.
- [ ] 35. Add provider circuit breaker.
- [ ] 36. Add retry-after parsing and bounded backoff.
- [ ] 37. Add provider latency and response-size metrics.
- [ ] 38. Add source freshness SLA monitoring.
- [ ] 39. Add provider outage alerts.
- [ ] 40. Add authenticated owner provider-health panel.
- [ ] 41. Add owner-facing endpoint configuration validation.
- [ ] 42. Add provider endpoint allowlist management.
- [ ] 43. Add DNS validation unit tests with private/reserved address fixtures.
- [ ] 44. Add redirect-chain integration tests.
- [ ] 45. Add outbound egress integration test in staging.
- [ ] 46. Add mock SearXNG contract test suite.
- [ ] 47. Add Bluesky provider contract test suite.
- [ ] 48. Add provider outage runbook.
- [ ] 49. Add provider credential rotation runbook.
- [ ] 50. Add provider config change audit events.
- [ ] 51. Add source terms-review expiry and renewal.
- [ ] 52. Add source readiness history.
- [ ] 53. Add per-query zero-result metrics.
- [ ] 54. Add per-query relevance rejection metrics.
- [ ] 55. Add qualified prospect yield metrics.
- [ ] 56. Add India state coverage metrics.
- [ ] 57. Add category coverage metrics.
- [ ] 58. Add language coverage metrics.
- [ ] 59. Add contact verification completion metrics.
- [ ] 60. Add buyer enquiry conversion attribution.
- [ ] 61. Add database-level promotion idempotency.
- [ ] 62. Add authenticated owner CRM action.
- [ ] 63. Add append-only promotion audit events.
- [ ] 64. Add tenant-isolation tests for promotion.
- [ ] 65. Add consent revocation race tests.
- [ ] 66. Add suppression race tests.
- [ ] 67. Add CI gate preventing paid API activation.
- [ ] 68. Add CI gate preventing automatic outreach.
- [ ] 69. Add CI gate preventing unverified CRM creation.
- [ ] 70. Add PII-safe provider diagnostics.
- [ ] 71. Add production rollout and rollback checklist.

## Validation and boundaries
- Added 20 focused request-boundary checks across the SearXNG reliability test suite.
- Batch 23 backend and inline JavaScript checks passed on commit `b928ef9`; final quality checks were still running when last inspected.
- Batch 24 CI status must be checked against its own latest commit.
- `redirect: error` blocks automatic redirect following, but this does not replace DNS resolution, IP-range validation, or infrastructure egress restrictions.
- No database changes, provider activation, paid API use, CRM writes, outreach, merge, or production deployment.