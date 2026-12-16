# UrbanLeads SearXNG Yahoo parser failure — 17 Dec 2026

## Verified production evidence

Render app logs for `urbanleads-searxng-gateway-ww4n` on 16 Dec 2026 show repeated Yahoo engine failures. The SearXNG Yahoo parser expects `.//div[contains(@class, "compText")]`, but the returned page has no matching element, raising `SearxEngineXPathException` in `searx/engines/yahoo.py` line 227.

The active Render service uses the `urbanleads-secure-searxng-gateway` branch, with auto-deploy disabled and preview generation off. Its settings currently retain Bing, Startpage and Yahoo, and Yahoo is explicitly enabled.

## Preview-only fix

This branch removes Yahoo from the SearXNG engine allowlist and engine definitions. Bing and Startpage remain enabled with five-second timeouts. This avoids repeatedly invoking the known-broken parser without disabling the entire search gateway.

## Regression checks

The new config regression test verifies:
- only Bing and Startpage remain in `keep_only`;
- Yahoo is absent;
- both retained engines are explicitly enabled;
- each retained engine retains its bounded timeout.

## Deployment boundary

No Render configuration was changed and no deployment was triggered. The change is isolated to a Git branch/PR for review. Render's auto-deploy is disabled, so merging or pushing this branch alone does not change the running service; a separately approved deploy is required.
