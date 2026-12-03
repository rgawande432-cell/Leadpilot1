# SearXNG adapter integration — staged

This change adds a SearXNG JSON adapter, wires it into the discovery worker as the first-choice provider when explicitly enabled and configured, and adds automated tests. It does not connect a live endpoint, change source-catalog settings, alter production secrets, or deploy the Supabase worker.

## Runtime requirements
- Set the Supabase Edge Function secret `SEARXNG_BASE_URL` to the HTTPS URL of an owner-controlled SearXNG instance.
- Enable the `searxng_self_hosted` source only after the instance's JSON output has been enabled and tested.
- The worker uses SearXNG as its primary search provider only when the source row is enabled, `terms_reviewed=true`, and `SEARXNG_BASE_URL` exists; otherwise existing Tavily/Bluesky fallback selection remains unchanged.\n- The worker currently makes at most two SearXNG queries per business job and retains the existing public-customer-post URL policy, buyer-intent classifier, freshness/location checks, and CRM consent boundaries.\n- Facebook and Instagram URLs are explicitly discarded by the SearXNG adapter. Google Business Profile and WhatsApp are not integrated.
- Search-engine results are not automatically buyer leads. Generic pages and unsupported URLs are discarded; accepted post URLs remain research candidates until classified.

## Operational limits
Self-hosting removes per-query API credits from SearXNG itself, but hosting, upstream engine throttling, availability, and search quality still impose limits. A free host that sleeps is not a reliable continuous search service.
