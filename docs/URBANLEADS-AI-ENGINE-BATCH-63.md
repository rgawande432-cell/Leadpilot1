# UrbanLeads AI Engine — Batch 63: SearXNG Domain Yield Diagnostics

## Problem addressed

The discovery worker already separated approved public-post URLs from general research results, but its persisted SearXNG diagnostics did not show which result domains contributed to each group. A successful search could therefore return many ordinary pages without exposing the source-domain mix needed to diagnose poor buyer-post yield.

## Implementation

- Count SearXNG result domains in bounded in-memory maps.
- Separate approved public-post domains from non-post research domains.
- Persist only validated hostnames and bounded counts; never persist raw result URLs or search text through these diagnostics.
- Keep existing URL allowlist, buyer-intent classifier, freshness, location, contact verification, consent, and CRM promotion gates unchanged.
- Add focused adapter and sanitizer tests, including 100-result and 100-domain matrices.

## Safety

- No source domain was added to the approved post allowlist.
- No provider was enabled or paid API added.
- No public research result was promoted to a lead.
- No production scan, database mutation, or deployment was triggered.

## Verification

The PR's GitHub Actions checks are required before this batch is considered verified. Domain counters are diagnostic evidence only; they do not prove buyer intent or create leads.
