 # Human Intelligence Review Assistant

The Human Intelligence Review Assistant is an authenticated, evidence-based human-in-the-loop workflow for discovery prospects.

- It checks source URL safety, publication freshness, explicit buyer-intent classification, category context, source locality evidence and owner-recorded contact verification.
- It explains missing evidence and blocks approval when any required evidence gate is absent.
- An owner may record a review decision. Approval means eligible for a separate manual CRM decision only.
- The append-only review ledger stores decision metadata, reviewer identity, reason code, consent channel and HTTPS evidence references. It must not contain buyer phone numbers or email addresses.
- A review event never creates a CRM lead, sends outreach, or turns a search result into a verified enquiry.
- The endpoint authenticates the Supabase session and derives owner identity from auth.getUser; it never trusts a client-supplied reviewer ID.

This assistant is deterministic and evidence-based; it does not claim to be a generative LLM. A model provider is not configured in the existing free-first environment.
