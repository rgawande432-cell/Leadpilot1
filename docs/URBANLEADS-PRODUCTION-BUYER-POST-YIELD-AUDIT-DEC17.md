# UrbanLeads production buyer-post yield audit — 17 Dec 2026

## Latest read-only job-state snapshot

- Latest read-only snapshot: 221 failed jobs total, 204 watchdog-terminalized failures, 17 other failures, and 0 running jobs.
- Exact one-to-one matching audit: 204 watchdog failures matched one-to-one; 0 shared-run ambiguous, 0 multiple-run ambiguous, 0 unmatched. The 17 other failures are outside the watchdog reconciliation predicate. These 204 remain candidates only; the RPC has not been executed.
- An earlier, separate snapshot recorded 1,245 completed and 193 failed jobs with no queued or running jobs; do not combine those older counts with the newer snapshot.
- `ai_discovery_runs`: 900 completed runs in the seven-day buyer-post yield audit window, with 0 aggregate signals found and 0 leads created.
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
2. The current free-first SearXNG + Bluesky source mix has not demonstrated usable buyer-post yield in the audited runs.
3. Yahoo parser failures remain visible in active Render logs; PR #123 removes Yahoo from the gateway allowlist, but the active service still runs the old configuration.
4. The next source-coverage feature must be based on actual public customer-authored post sources and verified sample yield. Do not loosen URL, freshness, buyer-intent, location, consent, or contact-verification gates merely to increase counts.
5. No fake prospects, automatic outreach, or unverified contact data may be introduced.

## Pending dependencies

- PR #122 latest head passed GitHub Actions run #2801 and has a READY Vercel preview. Its migration and worker code remain unmerged and unapplied.
- PR #123 GitHub tests and Vercel preview checks pass. Both Cloudflare Worker Builds checks failed / Not deployed on earlier checked heads; the latest docs-only commit does not have a fresh Cloudflare build result. The linked Cloudflare dashboard build details require authenticated account access.
- Production recovery migration, historical reconciliation RPC, worker deployment, and Render Yahoo configuration change remain unexecuted pending explicit approval.

## Safety boundary

This is a read-only audit record. No production data, migrations, worker deployments, Render configuration, CRM leads, or outreach were changed.
