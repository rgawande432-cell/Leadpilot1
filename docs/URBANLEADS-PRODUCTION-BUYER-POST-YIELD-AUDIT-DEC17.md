# UrbanLeads production buyer-post yield audit — 17 Dec 2026

## Current read-only production snapshot

- `ai_discovery_jobs`: 1,245 completed and 193 failed; no queued or running jobs in the latest snapshot.
- The newest job row in `completed` status was created on 13 Dec 2026 at 19:09 UTC. Later scans have been recorded as failures, including the watchdog-terminalized group.
- `ai_discovery_runs`: 900 completed runs in the seven-day audit window, with 0 aggregate signals found and 0 leads created.
- `leadpilot_public_prospects`: one record total, status `dismissed`, and zero contact-verified prospects.
- `ai_discovery_signals`: four records, all `rejected`.
- Search-result rows: 2,679 SearXNG, 800 Google News RSS, 323 Bluesky, 40 free_multi, and 16 Serper. The result count is not a buyer-lead count.

## Evidence from latest completed discovery reports

The latest reports show the approved customer-post providers returning no buyer posts:
- `provider_results_returned = 0`
- `approved_public_post_urls = 0`
- `public_customer_posts = 0`
- `raw_customer_posts_saved = 0`
- `lead_generation_status = no_customer_posts_found`

One report's SearXNG diagnostics show 78 raw results, all 78 rejected as non-post research URLs; engine counts were Bing 38 and Yahoo 40. The associated Bluesky full-text queries returned zero. This demonstrates that HTTP/provider request success and raw search result volume are not usable buyer-post yield.

## Implications

1. Fixing job persistence is necessary to restore reliable job status, but it will not by itself create buyer leads.
2. The current free-first SearXNG + Bluesky source mix has not demonstrated usable customer-post yield in the audited runs.
3. Yahoo parser failures are addressed in preview-only PR #123; the active Render service has not been changed.
4. The next source-coverage feature must be based on actual public customer-authored post sources and verified sample yield. Do not loosen URL, freshness, buyer-intent, location, consent, or contact-verification gates merely to increase counts.
5. No fake prospects, automatic outreach, or unverified contact data may be introduced.

## Pending dependencies

- PR #122 latest test fixes require a fresh CI run; GitHub Actions did not produce a new run after API-authored commits. Earlier run 2780 failed two tests before those fixes.
- Vercel preview build is rate-limited by the free daily deployment cap.
- Cloudflare previews for PR #122 and PR #123 reported Failed / Not deployed for the observed commits. Their dashboard build logs require an authorized Cloudflare account; no Cloudflare connector is available in this workspace.
- Production recovery migration, historical reconciliation RPC, worker deployment, and Render configuration deployment remain unexecuted pending explicit approval.

## Safety boundary

This is a read-only audit record. No production data, migrations, worker deployments, Render configuration, CRM leads, or outreach were changed.
