# UrbanLeads PR #31 release audit

Audit date: 2026-12-05  
Scope: read-only production schema checks and PR branch validation. No production changes were made.

## Code and preview

- PR #31 remains open and draft.
- Latest reviewed head: `435565dd3f21200bb481f13f55628360b6eb9afd`.
- Backend regression suite: passed (workflow run #973).
- Processing-pipeline syntax validation: passed.
- Vercel preview: READY at https://leadpilot1-citqdstwe-rgawande432-2767.vercel.app.
- Manual Scan queues through `enqueue_discovery_scan` and does not invoke the legacy processor.
- Worker verifies `x-leadpilot-worker-token` before retrieving the SearXNG Vault secret.
- No merge, production website deployment, Edge Function deployment, or migration application was performed.

## Production database compatibility

Read-only checks confirmed that all tables, columns, RPCs, and unique indexes referenced by the PR worker exist in the connected Supabase project.

The following worker RPC signatures and service-role execution grants were verified:
- `claim_leadpilot_discovery_jobs(p_limit integer)`
- `get_urbanleads_searxng_api_key()`
- `verify_leadpilot_discovery_worker_token(p_token text)`
- `upsert_leadpilot_growth_opportunity(...)`

The worker's upsert conflict targets also have matching unique indexes:
- `ai_discovery_search_results(business_id, url, job_id)`
- `ai_discovery_signals(business_id, dedupe_key)`
- `leadpilot_public_prospects(business_id, signal_id)`
- `ai_discovery_source_health(business_id, source_key)`

### Growth Engine permission gap found

The preview dashboard now distinguishes insufficient table privileges from generic outages and tells owners that their saved business data is safe while the permission release is pending. It does not hide the error or fabricate empty Growth Engine results.

### Growth Engine permission gap found

The production schema has owner-scoped RLS policies on `leadpilot_growth_opportunities` and `leadpilot_growth_experiments`, but the `authenticated` role has no table-level SELECT privilege. The dashboard's two SELECT queries therefore cannot work even though the policies exist.

The worker also lacks SELECT/INSERT privileges on `leadpilot_growth_experiments`, so it cannot reliably check for or save its daily experiment draft.

PR #31 adds migration `20261205140000_urbanleads_growth_experiment_worker_grants.sql` with the least-privilege grants:
- `authenticated`: SELECT only on both growth tables; existing owner RLS policies continue to filter rows.
- `service_role`: SELECT and INSERT on growth experiments only.
- No `anon` grants and no RLS policy changes.

This migration is committed but has **not** been applied to production. A read-only post-migration check is also committed at `supabase/verification/verify_growth_experiment_permissions.sql`; it validates the exact grants, confirms the owner SELECT RLS policies remain present, and rejects unexpected anon SELECT access.

## Migration history reconciliation blocker

The PR branch contains 12 migration files. Supabase reports 52 applied migration versions in the live project:
- 46 applied live versions have no matching file in the PR branch's `supabase/migrations` directory:
  - `20261126072423` — `leadpilot_core_businesses_leads`
  - `20261126072438` — `leadpilot_rls_performance_indexes`
  - `20261126120816` — `leadpilot_discovery_persistence`
  - `20261126121022` — `leadpilot_discovery_job_queue_and_sources`
  - `20261126122704` — `leadpilot_lead_qualification_fields`
  - `20261126123047` — `leadpilot_core_engine_scheduler`
  - `20261126123213` — `leadpilot_scheduled_scan_worker`
  - `20261126123256` — `leadpilot_register_public_search_connector_v2`
  - `20261126123654` — `leadpilot_in_app_notifications_for_new_enquiries`
  - `20261126123727` — `leadpilot_persistent_followup_reminders`
  - `20261126123747` — `leadpilot_due_followup_notification_scheduler`
  - `20261126123757` — `leadpilot_crm_due_followup_alerts`
  - `20261126123906` — `leadpilot_persistent_campaign_drafts`
  - `20261126123957` — `leadpilot_content_studio_saved_drafts`
  - `20261126124057` — `leadpilot_public_intake_rate_limit_table`
  - `20261126124103` — `leadpilot_intake_rate_limit_cleanup`
  - `20261126124113` — `leadpilot_atomic_intake_rate_limit`
  - `20261126124149` — `leadpilot_public_enquiry_consent_fields`
  - `20261126124447` — `leadpilot_status_change_notifications`
  - `20261126125123` — `leadpilot_batch1_crm_followup_integrity_performance`
  - `20261126125150` — `leadpilot_batch2_discovery_retry_queue`
  - `20261126125157` — `leadpilot_batch2_retry_delay_cast_fix`
  - `20261126125223` — `leadpilot_batch3_verified_signal_conversion`
  - `20261126125301` — `leadpilot_batch3_verified_intent_prospect_table`
  - `20261126125358` — `leadpilot_batch4_prospect_notifications`
  - `20261126125433` — `leadpilot_batch5_notification_controls_rls`
  - `20261126125540` — `leadpilot_batch7_public_enquiry_duplicate_guards`
  - `20261126125733` — `leadpilot_prospect_status_notification_upsert_fix`
  - `20261126125858` — `leadpilot_batch9_engine_health_report`
  - `20261126125958` — `leadpilot_public_intake_rate_rpc_service_role_grant`
  - `20261126130156` — `leadpilot_prospect_notification_trigger_security_fix`
  - `20261126130205` — `leadpilot_lead_status_notification_upsert_fix`
  - `20261126131025` — `leadpilot_secure_scheduled_external_discovery_worker`
  - `20261126135045` — `add_free_gdelt_news_discovery_source`
  - `20261126183627` — `leadpilot_public_discovery_opt_in_fields`
  - `20261127161447` — `urbanleads_meta_social_oauth_schema`
  - `20261128174911` — `auto_activate_discovery_for_new_businesses`
  - `20261128175012` — `lock_auto_discovery_trigger_function`
  - `20261128175353` — `grant_service_role_content_draft_access`
  - `20261128175912` — `grant_service_role_discovery_source_health`
  - `20261128175922` — `extend_engine_health_with_source_health`
  - `20261130145111` — `urbanleads_growth_intelligence_v1`
  - `20261130145330` — `urbanleads_growth_intelligence_fk_indexes`
  - `20261130151034` — `urbanleads_growth_opportunity_dedup_weekly`
  - `20261130151045` — `urbanleads_growth_opportunity_upsert_rpc`
  - `20261202133815` — `urbanleads_opt_in_buyer_request_engine`
- 6 migration files in the PR branch are not present in live migration history:
  - `20261126150000_leadpilot_lead_intent_score_details.sql`
  - `20261127180000_urbanleads_meta_social_oauth_schema.sql`
  - `20261202090000_urbanleads_five_minute_engine_and_reddit_rss_source.sql`
  - `20261202130000_urbanleads_opt_in_buyer_request_engine.sql`
  - `20261203090000_urbanleads_bluesky_public_buyer_intent_source.sql`
  - `20261205140000_urbanleads_growth_experiment_worker_grants.sql`

This is a material source-of-truth gap, not proof that the live schema is broken. Do not run `supabase db push` or assume this branch can reproduce a clean database until the missing migration files and unapplied local migrations are reconciled against the remote history. The grants migration should be applied only through a controlled, approved migration process after that reconciliation.

## Branch ancestry and merge scope

- Current `main` is the common ancestor of the category base branch and PR #31.
- `urbanleads-category-query-expansion` is 2 commits ahead of `main`; PR #31's head is 52 commits ahead of `main` and 0 behind.
- PR #29 is 3 commits ahead of `main` and contains overlapping dashboard/manual-scan edits.
- PR #31 is mergeable against its current base branch, but its merge scope is substantially larger than the latest few commits. Do not retarget or merge it to `main` without reviewing the full 52-commit integration history.

## Parallel pull-request coordination

- PR #29 is also open against `main` and changes `index.html` plus the manual-scan regression test. PR #31 now carries the same manual-queue behavior and historical-counter clarification. Do not merge both independently without reconciling the overlapping frontend/test changes.
- PR #32 adds a separate Node/Compose gateway under `infra/searxng/`; PR #35 changes the existing Render gateway under `searxng-gateway/`. The live Render service uses the latter path. Treat PR #32 as an alternate infrastructure option, not an automatic dependency of the Render service release.
- PR #35 remains the relevant trusted-client-IP middleware candidate for the current Render gateway. It is separate from the buyer-intent worker and remains undeployed.

## Release blockers and safe sequence

1. Restore/reconcile the missing migration history without replaying already-applied DDL.
2. Confirm the growth grant migration against the reconciled migration plan; apply only after explicit production approval.
3. Deploy the PR worker to a non-production environment first and verify scheduler claim, SearXNG requests, date filtering, and zero false CRM leads.
4. Validate the preview dashboard's Growth Engine and Manual Scan flows with an owner account.
5. Reconcile the separate Render trusted-IP middleware branch before gateway release.
6. Obtain explicit approval before production merge, database migration, Edge Function deployment, or domain deployment.

## Rollback notes

- Before production rollout, retain the currently deployed Edge Function v101 and the current Vercel production deployment as rollback targets.
- The growth-grant migration is additive; if it is ever necessary to reverse it, revoke only the exact grants introduced by that migration after confirming no worker/dashboard dependency remains.
- Do not delete prospect, signal, search-result, or historical run data as part of rollback.
