# UrbanLeads production migration history recovery

Status: in progress; recovery branch only.

## Source of truth
The production Supabase project's `supabase_migrations.schema_migrations` table records 52 migration versions and stores the original SQL statements. Recovery files are being copied verbatim from those recorded statements into this branch.

## Safety rules
- This branch is an archival/reconciliation branch, not a deployment branch.
- Recovered SQL must never be replayed against the production database.
- No production schema, data, grants, cron jobs, Edge Functions, or Vercel deployment were changed by this recovery.
- Existing repository migration files not represented in live history must be reconciled separately; do not delete or overwrite them blindly.
- Before any future migration push, compare each recovered statement to the live schema and establish a clean baseline.

## Recovery progress
- Production recorded migrations: 52.
- Recovered verbatim migration files added to this branch: 18.
- Remaining production records to recover: 34.
- Recovery source: live `supabase_migrations.schema_migrations.statements[1]`.
- Each recovered file includes a header marking it as recovered and warning not to replay it.

## Recovered range
The first 18 production migration records in version order are represented as SQL files under `supabase/migrations/`.

## Next steps
1. Recover remaining 34 records in version order.
2. Compare recovered SQL checksums and names against live migration records.
3. Compare repository-only migration files with live schema and migration history.
4. Produce a reconciliation report and a non-destructive baseline strategy.
5. Run CI on this branch; do not merge or deploy until review is complete.
