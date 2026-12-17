# UrbanLeads AI Engine — Batch 61: Provider Yield Health

## Production evidence reviewed (read-only)

- Production website deployment remained READY on the merged production commit.
- The discovery worker was ACTIVE at Supabase version 122.
- The database cron scheduler and worker trigger were active and succeeding.
- The 24-hour log window contained 1,430 worker HTTP calls, all HTTP 200.
- Four discovery configurations were active with a 60-minute cadence. The scheduler correctly avoids enqueueing a business again before its configured interval; a worker response with `claimed: 0` between due scans is expected, not itself a scheduler failure.
- The latest 95 completed discovery runs in the inspected 24-hour window recorded zero signals and zero leads.
- The 25 rows in `leads` were all marked `DEMO PREVIEW — NOT A REAL LEAD`; they are not genuine enquiries.
- Four `ai_discovery_signals` rows were rejected and the single public prospect was dismissed.
- Recent provider health recorded SearXNG and Bluesky as healthy even when the run had zero approved customer-authored posts. This was a misleading health signal.

## Implementation

1. Extended `sourceRunStatus` with an optional approved-result count.
2. A provider with successful HTTP/API requests but zero approved public customer posts is now marked `degraded`, not `healthy`.
3. The worker counts accepted post URLs separately for SearXNG and Bluesky after the strict URL allowlist and dedupe policy.
4. Provider health notes now include the accepted public-post count and explain zero-yield degradation.
5. Added focused policy coverage and a 100-case provider-yield matrix across five provider identifiers.
6. Added worker integration assertions to prevent future regressions.

## Safety and scope

- No paid provider was enabled.
- No source allowlist was relaxed.
- No public result was promoted to a CRM lead.
- No database migration or production data mutation was made.
- No scan was manually triggered.
- This change improves truthfulness of provider health; it does not itself create buyer demand or guarantee leads.

## Verification state

Code and regression tests are prepared on branch `urbanleads-batch-61-provider-yield-health`. CI must pass before a PR can be considered verified. Production deployment requires separate user approval.
