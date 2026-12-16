# UrbanLeads qualification diagnostics hardening — 16 Dec 2026

- Hardened the pure rejection-reason helper against null, array, and malformed input.
- Added explicit missing-source, missing-heuristic, and invalid-clock diagnostics.
- Kept diagnostics observational only: they do not modify buyer qualification, score, CRM promotion, consent, or outreach.
- Expanded regression coverage to 32 named cases, including 100 score-boundary and 100 publication-time cases.
- No production data, schema, provider configuration, or deployment was changed.
