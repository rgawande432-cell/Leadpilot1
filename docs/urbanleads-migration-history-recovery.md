# UrbanLeads production migration history recovery

Status: archival recovery complete; reconciliation and checksum verification pending.

## Source of truth
The production Supabase project's `supabase_migrations.schema_migrations` table records 52 migration versions and stores the original SQL statements. This branch now contains a corresponding migration file for every one of those 52 recorded versions. Existing repository-only migration files are preserved separately and have not been deleted or rewritten.

## Safety rules
- This branch is an archival/reconciliation branch, not a deployment branch.
- Recovered SQL must never be replayed against the production database.
- No production schema, data, grants, cron jobs, Edge Functions, or Vercel deployment were changed by this recovery.
- Existing repository migration files not represented in live history must be reconciled separately; do not delete or overwrite them blindly.
- Before any future migration push, compare each file byte-for-byte with its recorded source and compare the resulting schema against live production.

## Recovery progress
- Production recorded migration versions: 52.
- Production versions represented by a matching-named SQL file in this branch: 52/52.
- Newly reconstructed archival files: 46.
- Pre-existing repository migration files retained: 11 (of which 6 correspond to production versions and 5 are repository-only according to the earlier inventory).
- Recovery source for reconstructed files: live `supabase_migrations.schema_migrations.statements[1]`.
- Reconstructed files include a header marking them as recovered and warning not to replay them.
- Byte-for-byte checksum verification is still pending; file presence and matching names are not a checksum proof.

## Next steps
1. Verify the contents/checksums of all 52 production-version files against live recorded SQL.
2. Compare the five repository-only migration files with the live schema and migration history.
3. Produce a reconciliation report and a non-destructive baseline strategy.
4. Run CI on this branch; do not merge or deploy until review is complete.
