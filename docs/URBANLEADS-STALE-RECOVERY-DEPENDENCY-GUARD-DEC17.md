# UrbanLeads stale recovery dependency guard — Dec 17

## Change
The worker maps stale-recovery RPC failures to a fixed, allow-listed response.
- PostgreSQL undefined-function (42883) and PostgREST missing-RPC (PGRST202) return STALE_RECOVERY_RPC_UNAVAILABLE.
- Permission denial (42501) returns STALE_RECOVERY_PERMISSION_DENIED.
- Other failures return STALE_RECOVERY_FAILED.
- No raw database message, detail, hint, stack, or arbitrary error property is returned.

## Safety
The worker remains fail-closed: it does not continue to claim jobs when stale recovery is unavailable. This patch does not add a fallback that skips recovery, does not alter job states, does not create leads, and does not send outreach.

## Dependency
Production still requires the separately reviewed PR #115 migration before this worker can process jobs through the new recovery call. This PR does not apply that migration.

## Verification
The companion Node test file contains 28 deterministic tests for missing RPC, permission denial, transient failures, malformed input, output allow-listing, and privacy.
