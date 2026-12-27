# UrbanLeads worker persistence diagnostics — Dec 19

## Scope
The worker already verifies returned run/job rows and expected statuses. This change adds bounded, low-PII reporting for failed or unverified persistence writes without replacing those checks.

## Diagnostics
Only four stages are emitted: run completion, run failure marking, job completion, and job retry scheduling. Each entry contains an allow-listed stage, a sanitized database code, and an optional HTTP error status. Raw database messages, details, hints, user values, credentials, and source content are excluded. Duplicate entries are removed and output is capped at five.

## Safety
No qualification, freshness, locality, scoring, deduplication, consent, CRM promotion, outreach, schema, or production data behavior is changed. This branch is based on current main and is draft-only pending CI/review.
