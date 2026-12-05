# UrbanLeads production migration history recovery

Status: production migration SQL archival and byte-for-byte content verification complete; reconciliation and CI remain pending.

## Source of truth
The production Supabase project's `supabase_migrations.schema_migrations` table contains 52 recorded migration versions and their original SQL statements. All 52 SQL statements are now preserved in this branch. For six versions whose filenames already existed in the repository, the pre-existing files were preserved unchanged and an exact production copy was placed under `supabase/migrations/production-archive/`.

## Verification results
- Production migration records: 52.
- Production SQL statements compared against GitHub archive: 52.
- Exact content matches after normalizing trailing newline whitespace: 52/52.
- Six pre-existing migration files were not overwritten; their exact production SQL copies are in `supabase/migrations/production-archive/`.
- The archive also contains a few additional exact production copies created during recovery; these are archival duplicates, not new migrations.
- This verifies SQL statement content, not that migrations can safely be replayed or that repository history is a valid deployment baseline.

## Safety rules
- This branch is an archival/reconciliation branch, not a deployment branch.
- Do not replay recovered SQL against production.
- No production schema, data, grants, cron jobs, Edge Functions, or Vercel deployment were changed by this recovery.
- Existing repository-only migration files are preserved; do not delete or overwrite them blindly.
- Before any future migration push, compare repository files with the live schema and establish a non-destructive baseline.

## Remaining work
1. Reconcile the five repository-only migration files against the live schema and migration history.
2. Review SQL for security/RLS and dependency implications without executing it.
3. Produce a safe baseline/reconciliation plan.
4. Run CI on this branch.
5. Only then consider a reviewed PR; do not merge or deploy automatically.
