# UrbanLeads SearXNG Yahoo parser failure — 17 Dec 2026

## Verified production evidence

Render app logs for `urbanleads-searxng-gateway-ww4n` show repeated Yahoo engine failures, including fresh observations on 17 Dec 2026 at 07:26, 07:45, and 08:05 UTC. The SearXNG Yahoo parser expects `.//div[contains(@class, "compText")]`, but the returned page has no matching element, raising `SearxEngineXPathException` in `searx/engines/yahoo.py` line 227.

The active Render service uses the `urbanleads-secure-searxng-gateway` branch, with auto-deploy disabled and preview generation off. The live deployment is still commit `ee15b00fda46349f38165e503a14bd2510cf26a5` (message: “Mirror main PR72: restrict SearXNG to Bing Startpage and Yahoo”). The latest service inspection confirms the branch/configuration has not switched to this PR. Its settings currently retain Bing, Startpage and Yahoo, and Yahoo is explicitly enabled.

## Preview-only fix

This branch removes Yahoo from the SearXNG engine allowlist and engine definitions. Bing and Startpage remain enabled with five-second timeouts. This avoids repeatedly invoking the known-broken parser without disabling the entire search gateway.

## Regression checks

The new config regression test verifies:
- only Bing and Startpage remain in `keep_only`;
- Yahoo is absent;
- both retained engines are explicitly enabled;
- each retained engine retains its bounded timeout.

## Deployment boundary

No Render configuration was changed and no deployment was triggered. This PR's GitHub tests and Vercel preview are successful, but the Cloudflare Workers Builds checks for both `leadpilot` and `leadpilot1` are failing; their dashboard build details require authenticated Cloudflare access and the check summaries do not expose the underlying build error. The change is isolated to a Git branch/PR for review. Render's auto-deploy is disabled, so merging or pushing this branch alone does not change the running service; a separately approved deploy is required.
