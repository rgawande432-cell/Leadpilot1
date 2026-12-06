# UrbanLeads buyer-request rate-limit and retention test plan

Status: manual/isolated-database test plan. No production requests or customer data are used.

## Preconditions

- Apply the buyer-request engine migration and this rate-limit migration to a disposable Supabase branch/database only.
- Use synthetic contact hashes generated from clearly fake test strings. Never use a real phone number or email address.
- Confirm the test session is connected to the disposable database, not production.
- The attempt ledger validates lowercase 64-character SHA-256 hex values itself; it does not depend on the separate buyer-request hash-guard PR.

## Test cases

1. **Sequential limit:** submit five distinct synthetic requests with the same contact hash and unique dedupe keys inside 24 hours. Use a category/location combination that intentionally finds no opted-in business. Each valid unmatched attempt must remain in the ledger. A sixth distinct request should return `rate_limited: true`.
2. **Concurrent limit:** prepare four prior attempts for one synthetic hash. In two independent database sessions, invoke the RPC nearly simultaneously with that same hash and different dedupe keys. Exactly one may pass the 24-hour threshold; the other must observe the updated count and return rate-limited.
3. **Duplicate idempotency:** submit the same dedupe key twice. The second call should return `duplicate: true`, including when the contact is already at the rate limit, and must not create another attempt, buyer request, match, or CRM lead.
4. **Different contacts:** run concurrent requests with two different synthetic hashes. They should not block one another except for negligible advisory-lock hash collision probability.
5. **Transaction rollback:** in a disposable SQL transaction, invoke the RPC path and force a rollback. Confirm the attempt row and all related writes roll back, and the transaction-scoped advisory lock is released.
6. **Permission boundary:** confirm `anon` and `authenticated` cannot execute `submit_urbanleads_buyer_request(jsonb)` or the cleanup function; `service_role` retains the intended RPC/table permissions.
7. **Hash validation:** verify malformed, empty, uppercase, and non-64-character contact hashes or dedupe keys are rejected before a ledger row is written.
8. **Retention function:** insert synthetic ledger rows with timestamps older and newer than 48 hours, call `purge_urbanleads_buyer_request_attempts()`, and verify only rows older than 48 hours are deleted.
9. **Cron registration:** confirm exactly one active `urbanleads-buyer-request-attempt-cleanup` job exists with schedule `0 3 * * *` and command `select public.purge_urbanleads_buyer_request_attempts();`.

## Acceptance criteria

- The concurrent-limit test never permits both sessions to pass when only one slot remains.
- Unmatched requests count toward the same 5-per-contact/24-hour limit.
- A duplicate retry remains a duplicate and does not consume another slot.
- Hash-only ledger records are removed after 48 hours; no raw contact or requirement fields are stored in the ledger.
- No test creates real customer data, changes a real business opt-in, or sends an external notification.
- Record query output and database version in the PR review before any production rollout.
