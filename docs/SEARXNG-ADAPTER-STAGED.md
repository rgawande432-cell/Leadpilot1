# SearXNG adapter integration — staged

This change adds a standalone SearXNG JSON adapter and automated tests. It does not connect a live endpoint, change source-catalog settings, alter production secrets, or deploy the Supabase worker.

## Runtime requirements
- Set the Supabase Edge Function secret `SEARXNG_BASE_URL` to the HTTPS URL of an owner-controlled SearXNG instance.
- Enable the `searxng_self_hosted` source only after the instance's JSON output has been enabled and tested.
- The worker must call this adapter and retain the existing public-customer-post URL policy, buyer-intent classifier, freshness/location checks, and CRM consent boundaries.
- Search-engine results are not automatically buyer leads. Generic pages and unsupported URLs are discarded; accepted post URLs remain research candidates until classified.

## Operational limits
Self-hosting removes per-query API credits from SearXNG itself, but hosting, upstream engine throttling, availability, and search quality still impose limits. A free host that sleeps is not a reliable continuous search service.
