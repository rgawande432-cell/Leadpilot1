# UrbanLeads qualification rejection diagnostics — privacy-safe samples

- Existing aggregate rejection reason counters remain intact.
- Each discovery report now includes at most 10 sanitized rejection samples.
- A sample contains only provider key, source hostname, normalized publication date, and reason codes.
- It deliberately excludes post title/body, full URL, URL path identifiers, query parameters, and contact details.
- Samples cover both location-gate rejection and strict buyer-intent/freshness/score rejection.
- This is observability only: qualification thresholds, prospect creation, CRM promotion, consent, and outreach are unchanged.
- Regression coverage includes malformed input, URL privacy, date handling, reason-code sanitization, output caps, and deterministic score/date matrices.
- No production migration, data write, provider activation, merge, or deployment was performed.
