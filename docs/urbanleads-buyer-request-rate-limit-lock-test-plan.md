# UrbanLeads buyer-request rate-limit lock test plan

Status: manual/isolated-database test plan. No production requests or customer data are used.

## Preconditions

- Apply the buyer-request engine migration and the proposed rate-limit-lock migration to a disposable Supabase branch/database only.
- Apply the SHA-256 hash-format guard migration before testing. The RPC expects a non-empty, lowercase 64-character SHA-256 contact hash and dedupe key.
- Use synthetic contact hashes generated from clearly fake test strings. Never use a real phone number or email address.
- Ensure no test session points at production.

## Test cases

1. **Sequential limit:** submit five distinct synthetic requests with the same contact hash and unique dedupe keys inside 24 hours. The requests should follow the existing matching/no-match behavior. A sixth request should return `rate_limited: true`.
2. **Concurrent limit:** prepare four prior counted requests for one synthetic hash. In two independent database sessions, invoke the RPC at nearly the same time with that same hash and different dedupe keys. Exactly one request may pass the 24-hour threshold; the other must observe the updated count and return rate-limited.
3. **Duplicate idempotency:** submit the same dedupe key twice. The second call should return `duplicate: true` and must not create another buyer request, match, or CRM lead.
4. **Different contacts:** run concurrent requests with two different synthetic hashes. They should not block one another except for negligible hash-key collision probability.
5. **Transaction rollback:** in a disposable SQL transaction, acquire the lock through the RPC path and force a rollback. Confirm the transaction-scoped lock is released automatically.
6. **Permission boundary:** confirm `anon` and `authenticated` cannot execute `submit_urbanleads_buyer_request(jsonb)`, while `service_role` can.
7. **Hash validation:** verify malformed, empty, uppercase, and non-64-character hashes are rejected by the separate hash constraints before relying on the advisory lock.

## Acceptance criteria

- The concurrent-limit test never permits both sessions to pass when only one slot remains.
- No raw contact value is stored in the lock key or test fixtures.
- No test creates real customer data, changes a real business opt-in, or sends a notification externally.
- Record query output and database version in the PR review before any production rollout.

## Important limitation

The current buyer-request RPC deletes an unmatched request after matching returns zero businesses. Consequently, unmatched attempts are not retained in `urbanleads_buyer_requests` and do not contribute to the current 24-hour request-count query. This lock closes the concurrent check-then-insert race for rows that are counted; it does **not** by itself rate-limit repeated unmatched attempts. That requires a separate privacy-minimizing attempt ledger or edge-level abuse control, with its own retention policy and tests.
