# UrbanLeads queue scheduled_at invariant regression batch — 17 Dec 2026

## Production evidence (read-only)
The current production snapshot contains 213 failed discovery jobs and 4 running jobs. A separate correlation query found 196 failed jobs with exactly one matching completed discovery run, while 17 failed jobs had no matching completed run. The 196 are candidates for a bounded reconciliation operation only; the remaining 17 must not be marked complete without run evidence.

## Change
Adds deterministic tests around the existing `buildDiscoveryRetryQueuePatch` helper:
- successful retry scheduling persists a valid, non-null `scheduled_at`;
- retry timestamp errors fail closed into terminal failure;
- terminal paths clear retry metadata while preserving a valid schedule/completion timestamp;
- 100 valid retry instants and 100 malformed retry values exercise the persistence invariant;
- invalid worker clock values cannot create a null schedule;
- CRM creation and outreach remain false in every tested path.

## Safety
Tests only. No worker behavior, thresholds, source qualification, CRM promotion, consent, outreach, database schema/data, migration, or production deployment is changed. PR is stacked on the publication-date provenance recovery branch and requires its dependency chain to be reviewed in order.
