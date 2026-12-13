# UrbanLeads AI Engine — Batch 43

## Buyer-intent query quality

- Strengthened discovery query scoring for direct service requirements, quote requests, and provider-finding language.
- Added Hindi, Marathi, and Hinglish phrase recognition coverage to the scorer.
- Reduced priority for seller-promotion wording (offers, discounts, contact-us, DM-to-order, and book-now language).
- Preserved the existing four-host query balance, per-run query budget, location rotation, and source allowlist.
- Did not relax public-post URL, freshness, location evidence, buyer qualification, contact verification, consent, or CRM promotion gates.
- No provider, paid API, key, database schema, or production setting was changed.

## Regression coverage

Added tests for service-required phrases, seller-promotion suppression, malformed/empty inputs, deterministic selection, host budget, duplicate prevention, seed rotation, job/vacancy penalties, and safe non-string inputs.

## Validation and release

CI results must be read from the latest PR head before this batch is called verified. PR #101 remains the working branch; production deployment and merge are not authorized by this batch.
