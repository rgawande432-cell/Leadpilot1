# Migration history reconciliation — 26 December 2026
Repository: `rgawande432-cell/Leadpilot1`
Branch: `feat/ai-dukaan-manager-batch4`
Observed live Supabase project: `hbuttmjdlzqwxlqdkgca`

## Branch inventory
- 80 SQL migration files were present in the branch before this reconciliation.
- 39 AI Dukaan Manager migration files exist in the branch (inventory through collection recovery summary).
- One duplicate migration version was found: two UrbanLeads migrations both used `20261206120000`.
- The collision was resolved without changing SQL contents:
  - buyer request rate-limit lock -> `20261206120100_urbanleads_buyer_request_rate_limit_lock.sql`
  - configurable discovery cadence -> `20261206120200_urbanleads_configurable_discovery_cadence.sql`
- AI Dukaan purchase-return audit collision was previously moved to `20261224275000`; the disposable PostgreSQL workflow path was updated to match.

## Live history comparison
- The live project was healthy and reported PostgreSQL 17.12.
- The observed live migration history ended at `20261218142202`.
- Neither of the two `20261206120000` branch files appeared in the live history at inspection time.
- None of the 39 AI Dukaan migrations dated 24 December appeared in the live history.
- The two buyer OTP/privacy migrations dated 24 December also did not appear in live history.
- No migration was applied to the live project. This is a read-only comparison, not a production migration plan.

## Ordering and release rules
1. Branch migration versions must be unique before any migration runner is used.
2. Preserve dependency order; the two renamed 6 December migrations are independent of each other and remain before the later 6 December migrations.
3. AI Dukaan migration chain is branch-only and must be validated against disposable PostgreSQL first.
4. Do not reconcile by inserting rows into live `schema_migrations`, replaying migrations, or editing production state.
5. Do not implement official Batch 45 until the exact original ordered 236-item manifest and original snapshot bytes are recovered. The recovery counter remains 116/236; no substitute was reconstructed.
