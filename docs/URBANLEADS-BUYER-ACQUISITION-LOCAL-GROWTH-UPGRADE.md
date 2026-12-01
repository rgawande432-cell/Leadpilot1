# UrbanLeads Existing Engine Upgrade — Buyer Acquisition + Sales

Status: **upgrade work branch; integrations not yet connected or deployed**.
Do not reset the project or replace the existing discovery worker, CRM, business profile, queue, or scheduled automation.

## Highest priority: genuine buyer leads, enquiries and sales
Google Maps/Business Profile is deferred. It is NOT a current focus and must not block buyer acquisition work.

The primary product outcome for any registered local business/category is to find genuine potential customers, help convert them into enquiries, and support sales. Examples include shoes, clothes, electronics, furniture, construction, real estate and services.

## One-click AI growth engine
Business owner should press Start AI Engine once. Existing active discovery configuration and scheduled queue are reused. Engine orchestrates:
1. Analyze business category, niche, product/service, location, actual prices/budgets (if supplied), buyer needs and facts.
2. Build category-specific buying-intent phrases: “need/looking for/buy”, price/budget bands, exact product/service, local intent, recommendations, quotes, urgent, bulk/quantity, and other relevant signals.
3. Discover through permitted permanent-free public sources. No credit/quota/trial APIs or paid APIs. Never bypass login, CAPTCHA, robots/terms, or platform restrictions.
4. Separate research candidates, potential buyer signals, evidence-backed qualified signals and actual inbound enquiries.
5. Filter for genuine individual buying intent, business/product relevance, locality, recency, duplicates and spam. Do not count generic articles, keyword matches or research results as leads.
6. Save qualified evidence to the existing pipeline and actual inbound enquiries to CRM. Score with evidence/recency/location/need/budget/urgency only where evidence exists.
7. Generate business-specific organic posts, helpful content and promotion drafts. Publish only via authorized connected channels and supported permissions.
8. Capture form/connected-channel enquiries, notify owner, and assist with compliant follow-up, consent and opt-out.
9. Monitor sources, scan schedule, retries, qualification and CRM ingestion. Report failures and zero results honestly; no fake leads or metrics.

## Five-minute continuous engine requirement (high priority)
User requirement: after one-time Start AI, the system should run continuously and refresh discovery/qualification/pipeline/dashboard/CRM every 5 minutes, aiming to surface new genuine buyer signals and enquiries as quickly as sources permit.

- Configure a 5-minute orchestration/refresh cycle (subject to provider limits, source terms, server/scheduler reliability, and backoff).
- Each cycle: check due source jobs and health; rotate business-specific buyer-intent queries; collect newly available public/authorized signals; qualify against evidence; deduplicate against existing candidates/leads/enquiries; persist only real records; update CRM pipeline/dashboard timestamps and counts; notify owner for actionable new qualified items.
- Dashboard should show: last scan, next scheduled scan, sources healthy/unavailable, scan status, new buyer signals, qualified potential leads, actual inbound enquiries, CRM updates, and follow-up tasks. Keep the statuses separate and show zero truthfully.
- Use a persistent queue/scheduler and idempotent processing so cycles don't create duplicate leads. Avoid overlap; retry transient errors with exponential backoff and respect provider/source rate limits.
- Five minutes is the desired scan and dashboard refresh interval, NOT a guarantee that every five minutes a new lead, enquiry, or sale will exist. Never fabricate leads or sales; explicitly show no-new-results or source failure.
- Sales cannot be marked generated/closed without evidence of actual conversion. Report sales only when user/business records confirm them.
- Validate end-to-end on test cases and real permitted sources: one click start/resume, cycle runs, signal qualification, CRM ingestion, dashboard refresh, notifications, duplicate suppression, error recovery and scheduler persistence.

## Business-agnostic buyer-intent discovery
- Queries must be dynamically adapted to business/product/service and customer language, not static generic keywords.
- Budget examples should be relevant to that product's real price range; avoid blindly adding unrelated thresholds.
- Prioritize specific buyer requests with evidence of need, budget, location, timeframe or urgency when present.
- Keep public buyer signals vs research candidates vs verified potential leads vs actual enquiries distinct.
- Only use public/authorized contact details. Do not fabricate identities, phone/email, intent, messages, budgets or contactability.
- Sources must be lawful/permitted, permanent-free and without quota/trial/paid dependencies; obey source restrictions and rate limits.

## Deferred: Google Maps / Google Business Profile
- Not part of the current priority and should not delay lead/enquiry/sales engine work.
- Keep existing disconnected status transparent; no pretend integration.
- Revisit profile audit/claim, optimization, posts and insights only after the main buyer-acquisition workflow is working and tested.

## Dashboard expectations
- Main: engine active/paused; scans; buyer signals (clearly labelled); qualified potential leads; actual enquiries; CRM follow-ups.
- No fabricated metrics; zero remains zero. Plain, understandable owner-facing copy.
- Do not call research articles or generic content “leads” or “enquiries.”

## Acceptance checks
- One click reuses/resumes existing business discovery configuration without duplicate configs/businesses.
- Business-specific buyer-intent query plans include product/service and sensible budget/local/need intent and are rotated.
- Scheduler and queue continue automatically; owner does not need manual keyword/source selections.
- Candidate research is not shown as a confirmed enquiry.
- Test no-results, provider failure, duplicate, non-buyer article, genuine buyer signal, inbound enquiry capture, CRM ingestion, notification and follow-up paths.
- Existing CRM, content drafts, business data and scheduled discovery are preserved.
- Preview deployment and smoke tests before production; production only after user approval.

## Branch implementation started (2 Dec 2026)
- Branch: `urbanleads-growth-engine-upgrade` (not main/production).
- Query builder: budget-intent query variants for ₹500, ₹1,000 and ₹5,000 (plus Rs variants) were added to existing lanes. Next, make intent discovery product-price-aware and evidence-driven; preserve existing lanes/config.
- Dashboard: a Google Maps/local-growth informational card exists but is deferred; disconnected status remains transparent.
- Tests: assertions for budget variants added, but local tests have not yet been run.
- Next implementation focus: business-agnostic genuine buyer intent discovery, robust source adapters and health reporting, qualification (not article matching), end-to-end one-click scan → qualification → pipeline/CRM → owner notification and compliant follow-up. Maps integration stays deferred.

## Power-engine iteration (2 Dec 2026)
Owner approved autonomous improvement of the engine on the preview branch; production remains untouched.
- Expanded buyer-intent plan from 18 to 25 rotating lanes: direct need/looking-to-buy, purchase, recommendation/trust, quote/estimate, product-specific price/budget, urgent/time-sensitive, bulk/wholesale, local-nearby, seller/brand comparison, booking, English/Hinglish/Hindi phrasing, and site-scoped public community queries.
- Budget phrases are category-aware: footwear uses relevant low-to-mid retail bands; construction uses lakh-level project budget and per-square-foot estimate language; electronics uses larger retail bands; jewelry uses budget/price-range language. Owner-provided price/budget ranges take priority.
- Worker now passes business description/audience and optional configured price/budget context into query generation.
- Added tests for category-specific budget/query intent, profile-supplied ranges, bulk intent, and rotating scan coverage.
- Removed the informational Google Maps card from the preview branch; Maps remains deferred.
- CI/test execution still pending. Search-source reliability is an external blocker: Google News RSS is research-only and DuckDuckGo currently fails parsing in the hosted worker. This iteration improves intent coverage but does not claim new qualified leads until the source pipeline is proven.

- Classifier update: added “looking to buy/find/hire”, “in need of”, “need help finding”, “anyone selling/any seller”, “please share price/details”, “DM price/details”, and Hindi “लेना है” buyer phrasing; tests cover English/Hindi direct-intent examples.
- Vercel preview for latest branch commit is READY: https://leadpilot1-8trg9hd2o-rgawande432-2767.vercel.app
- Local harness validation passed for 25 query lanes, footwear and construction budget variants, owner-provided range precedence, bulk/wholesale lanes, and rotation. Full repository CI is not yet confirmed; Vercel deployment READY is not a substitute for regression tests.

## Continuous engine/source resilience iteration (2 Dec 2026)
- Added branch migration to support minute-level scan cadence, set active discovery configs to 5-minute cadence on migration application, and updated the enqueue scheduler to prevent duplicate queued/running jobs.
- Dashboard activation/auto-config now requests a 5-minute scan interval while preserving the legacy hour field for compatibility.
- Added provider cooldown policy: a source with at least two consecutive failures is skipped for 30 minutes; its health row is not overwritten during cooldown. Successful/degraded sources remain active.
- Added a public RSS parser and Reddit search RSS adapter. Reddit source is cataloged disabled and terms-review-pending; the adapter is not queried unless the source is explicitly enabled and terms reviewed.
- Reduced free RSS feed query calls to one per provider per scan and DuckDuckGo to two query attempts per scan, respecting source cooldown.
- Backend CI command now includes JS and CommonJS tests; workflow expands to npm test and Deno type-check discovery functions.
- These migration changes are preview-branch only and have not been applied to the live Supabase project. CI execution has not yet been confirmed.
