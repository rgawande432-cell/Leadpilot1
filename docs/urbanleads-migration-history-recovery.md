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

## Read-only live-schema reconciliation findings (6 Dec 2026)
- `leads.intent_level`, `score_breakdown`, `score_reasons`, and `score_disclaimer` exist in production even though their migration filename is not in the production migration ledger.
- Both Meta OAuth tables exist in production, despite their migration filename being absent from the ledger. Their presence does not mean Facebook/Instagram integration is fully configured or connected.
- Buyer request tables, match table, RPC, and business opt-in column exist in production, despite the corresponding migration filename being absent from the ledger.
- The buyer-request RPC is executable by `service_role`; it is not executable by `anon` or `authenticated`. Both buyer-request tables have RLS enabled and currently have zero explicit policies. Keep access service-role-only unless a reviewed policy design is introduced.
- Bluesky source is enabled in production. Reddit RSS is disabled.
- The five-minute engine migration is not reflected in live schema: `ai_discovery_configs.scan_interval_minutes` is absent. The live `enqueue_due_discovery_scans()` function still uses `scan_interval_hours` and an hours-based run window. The enqueue cron runs every minute, but that does not mean each business is scanned every minute or every five minutes.
- Live cron inventory includes enqueue every minute, discovery Edge Worker every minute, retry every 10 minutes, self-heal watchdog every 5 minutes, and follow-up notifications every 15 minutes. The worker cron invokes the deployed Edge Function; it is distinct from the enqueue function.
- The five repository-only migration files are therefore a mixed state: several related objects already exist live, but the five-minute interval schema/function change is missing. Do not apply these files as a batch. Reconcile object definitions, grants, triggers, and data first.

## Review notes before any deployment
- The buyer-request function depends on the caller supplying non-empty, stable `contact_hash` and `dedupe_key`; the SQL currently coalesces missing values to empty strings. Validate those values at the API boundary and add defensive SQL validation in a separately reviewed change before broad public launch.
- The five-minute migration updates all active discovery configs and replaces the enqueue function. It is not safe to replay blindly and its current production counterpart is still hours-based.
- These are observations and recommendations only; no SQL changes were applied to production.


## Follow-up application and scheduler audit (6 Dec 2026)

### Five-minute scheduler mismatch confirmed
- The production definition of `public.enqueue_due_discovery_scans()` selects active configs using `scan_interval_hours` and `make_interval(hours => ...)`; it does not reference `scan_interval_minutes`.
- The archived candidate migration adds `scan_interval_minutes`, updates active configs to five minutes, and replaces the enqueue function. None of that candidate change is currently active in production.
- The scheduler also suppresses enqueueing while a queued/running job exists and while a recent run is inside the configured interval. Therefore, changing the cron cadence alone cannot deliver five-minute scans.
- Do not apply the candidate migration as-is: it also forces all active configs to five minutes and changes the Reddit catalog row. Reconcile intended per-business limits, provider backoff, and existing function behavior first.

### Buyer-request endpoint and RPC review
- The deployed `buyer-request` Edge Function is ACTIVE, version 1, with JWT verification disabled. It performs its own POST, consent, required-field, phone/email, and basic spam checks before using the service-role client to call the RPC. The public endpoint therefore needs continued abuse/rate-limit monitoring; do not expose service-role credentials to clients.
- The Edge Function computes SHA-256 contact and dedupe hashes from validated contact/category/location/date values. The SQL RPC nevertheless accepts missing hashes as empty strings via `coalesce`; add defensive non-empty/format validation in a separately reviewed SQL change before public launch.
- **API response wording mismatch (customer-facing page already handles this correctly):** when the RPC finds zero opted-in matching businesses, it deletes the just-inserted buyer-request row and returns `matched_business_count: 0`. The Edge Function originally responded HTTP 201 with the misleading API message “Your requirement was saved.” The public `buyer-request.html` page does not display that API message; it shows its own notice that the request was not sent and contact details were not retained. A separate draft fix PR #37 corrects the API wording and preserves the entered form values so the customer can retry with a nearby area. Do not silently retain customer PII without a reviewed purpose/retention policy.
- The RPC creates up to five CRM leads only for opted-in businesses and only when category/location matching succeeds. A matched lead is a customer-submitted request, not independently verified purchase intent; preserve that qualification distinction in CRM/UI.
- The RPC is service-role-only and both request tables have RLS enabled with no public policies. Keep this boundary unless a reviewed access model explicitly requires otherwise.

### Scope and safety
- This is a source/live-state review only. No production SQL, Edge Function, cron, GitHub default branch, or deployment was changed.
- Release blockers: resolve the unmatched-request confirmation mismatch; add defensive hash validation; reconcile and test the five-minute scheduler without applying the historical migration wholesale; run end-to-end tests with synthetic data and verify that no test contact data reaches real businesses.
