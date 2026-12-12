# UrbanLeads AI Engine — Batch 37

## Provider recovery and cooldown hardening

This batch improves the recovery behavior of the existing free/public discovery providers. It does not add a provider, enable a paid API, relax buyer qualification, or create CRM leads.

### Implemented
- Keep the existing two-consecutive-failure threshold.
- Preserve the existing 30-minute base cooldown.
- Double cooldown duration for each additional consecutive failure.
- Cap cooldown at six hours to avoid indefinite provider suppression.
- Validate failure counts as non-negative safe integers.
- Treat negative, fractional, unsafe, and malformed failure counts as zero.
- Validate cooldown base duration and fall back to a safe default.
- Validate cooldown cap and prevent a cap below the base duration.
- Require provider status to be exactly failed before applying cooldown.
- Require a valid last-checked timestamp.
- Ignore future timestamps rather than suppressing the provider.
- Allow retry immediately after the cooldown expires.
- Preserve healthy status when successful queries exist.
- Preserve degraded status when successes and failures coexist.
- Preserve failed status when all attempted queries fail.
- Preserve disabled status for explicitly disabled sources.
- Distinguish cooldown/no-success from an active provider failure in run status.
- Do not mark a recovered provider disconnected when it succeeds during a mixed run.
- Add a deterministic health diagnostic helper.
- Expose calculated cooldown duration.
- Expose remaining cooldown without returning negative values.
- Expose whether the last-check timestamp is valid.
- Keep provider-health decisions deterministic under an injected clock.
- Keep the policy independent of Supabase and network access.
- Integrate through the existing worker import; no database schema change.
- Add 26 Node regression cases and include them in the UrbanLeads quality workflow.

### Safety boundaries
- No new public data source or scraper.
- No paid Tavily search enabled.
- No change to source URL allowlists, location checks, freshness checks, buyer-intent thresholds, contact verification, consent, CRM promotion, or outreach.
- No production data mutation or deployment.

### Validation status
GitHub Actions will run the provider cooldown tests and the existing worker checks for the updated branch. Do not treat tests as passed until the latest head's workflow result is complete.
