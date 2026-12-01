## Latest engine upgrade (2 December 2026)

- Supabase Edge Function `leadpilot-discovery-worker` deployed and ACTIVE at version 82.
- Buyer-intent search rotation increased from 3 to 6 query lanes per scan; DuckDuckGo public search runs up to 6 parallel queries when enabled.
- Free DuckDuckGo public search source enabled (terms reviewed). Google News RSS remains research-only; it is not qualified as a buyer lead.
- Discovery worker cron and due-scan enqueue cron both verified ACTIVE every minute; retries remain every 10 minutes.
- Existing active discovery configs were set to a 1-hour scan interval; new configs default to 1 hour. Four active businesses were enqueued by the due-scan function during this upgrade.
- The worker remains one job per invocation to limit search-provider load; minutely scheduling is intended to drain small queues faster. For a single newly registered business, initial discovery is expected to begin within a few minutes when public sources respond.
- **Not yet verified after this deployment:** actual new buyer signals, CRM lead creation, and publicly available contact extraction. A 5-minute target is an operational goal, not a guarantee of lead results. Public sources may be blocked or have no buyer posts; never fabricate contacts or treat articles as enquiries.

# UrbanLeads Automatic Lead Engine — Status

Updated: 29 November 2026

## Active automatic workflow

- Retailer profile triggers active discovery config.
- Scheduled scans (default 4 hours), queue scheduler every 30 minutes, worker every 5 minutes, retries every 10 minutes.
- Worker concurrency: up to 3 jobs.
- Search: free Google News RSS and Bing News RSS. GDELT disabled due repeated timeouts. Brave Search optional; API key not configured.
- Intent classifier v4: local free multilingual rules, explicit buyer-request and recommendation patterns, freshness guard (21 days when date is available), relevance/area scoring, and conservative rejection of editorial/news/disruption. Qualified signals require a business-term match, intent pattern, freshness, and score threshold.
- AI classification is not a paid-key blocker anymore for basic filtering: rules classifier runs without external AI. LLM is optional enhancement.
- Automatic content drafts: daily business-specific draft saved to Content Studio.
- Source-health tracking in backend.
- No fake leads are created.

## Current verification (live check: 29 November 2026)

- Automatic config trigger previously passed.
- Cron jobs are active: discovery worker trigger every 5 minutes, enqueue every 30 minutes, retries every 10 minutes.
- Supabase Edge Function `leadpilot-discovery-worker` version 26 repeatedly returned HTTP 503 `BOOT_ERROR`. Root cause was confirmed in live logs: an unmatched outer parenthesis in the buyer-question regex caused boot-time syntax failure. The classifier was extracted to `classifier.js`; this fix was deployed directly to Supabase as version 27 at 05:43 UTC, and Supabase accepted the deployment (`ACTIVE`). Verified after deployment: version 27 booted successfully and scheduled invocation returned HTTP 200 at 05:45 UTC.
- Live database check after recovery: completed jobs increased from 21 to 24, queued jobs decreased from 14 to 11, and three discovery runs completed at 05:45 UTC. Those runs returned 0 signals and 0 leads; this is an honest result, not fabricated data. Continued queue drain and broader end-to-end CRM verification remain pending.
- RSS discovery scan completed previously; one false positive was identified during audit and rejected. Classifier v25/v26 qualification is conservative and public signals are not confirmed buyers.
- Brave API key is not connected; GDELT remains disabled due repeated timeouts. Free Google/Bing RSS is the fallback.
- Current batch branch fixes: (1) content-generation defaults and templates are English-only; (2) discovery worker AI calls use configured `OPENAI_MODEL` rather than a literal placeholder; (3) daily organic draft prompts/fallback are English-only; (4) classifier module has a 7-case regression test file, included in `npm test`; backend test workflow passed, and Deno Edge Function type-check passed; (5) a false-positive editorial rule rejecting “looking for furniture stores in Pune” was removed; (6) public Intent Search uses free Google/Bing RSS even when GDELT is disabled, with server-side relevance/area/intent eligibility checks; (7) dashboard activation text distinguishes configured automation from verified worker health. The worker fix is now deployed to Supabase version 27. The remaining code/UI/SEO changes are on the draft PR branch, with Vercel preview ready; Cloudflare preview builds for both Workers still fail on latest commit `612554b`; private logs need review to diagnose exact failure. Manual classifier validation: 7/7 scenarios passed (explicit buyer, recommendation question, editorial, unrelated news, wrong area, generic term, stale signal). SEO audit: robots.txt and sitemap present; 18 sitemap article pages all exist; sampled SEO pages have title, meta description, canonical, Open Graph and structured data.
- End-to-end background execution, actual CRM enquiries and automatic social publishing remain unverified or unavailable.

## Pending blockers for true acquisition

- OpenAI key: optional enhancement; local rules classifier and templates work without it.
- Brave API key: optional broader web-search provider.
- Social publishing and real enquiry capture: still require approved account connection/permissions and implementation/testing.
- No promise of guaranteed leads; public web/news signals are unverified.
