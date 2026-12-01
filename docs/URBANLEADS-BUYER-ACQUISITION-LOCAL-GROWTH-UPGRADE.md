# UrbanLeads Existing Engine Upgrade — Buyer Acquisition + Local Growth

Status: **upgrade work branch; integrations not yet connected or deployed**.
Do not reset the project or replace the existing discovery worker, CRM, business profile, queue, or scheduled automation.

## Non-negotiable product outcome
Help registered businesses acquire genuine buyers, enquiries and sales. Lead discovery is the primary goal; local SEO, Google profile, organic marketing, content, enquiry capture, CRM and follow-up are supporting conversion channels.

## One-click engine orchestration
Business owner should press Start AI Engine once. Existing active discovery configuration and scheduled queue are reused. Engine orchestration must:
1. Analyze business category, niche, real product/service, location, price/budget range (if provided), ideal buyer and business facts.
2. Build category-specific buyer-intent phrases (budget, product-specific, service-specific, “near me”, need/looking for, recommendation, quote, urgent, bulk/quantity), rotate coverage, avoid generic keyword-only leads.
3. Discover through permitted permanent-free public sources. No credit/quota/trial APIs or paid APIs. Never bypass login, CAPTCHA, robots/terms, or platform restrictions.
4. Preserve research candidates, potential buyer signals, verified signals, and actual inbound enquiries as separate statuses.
5. Filter by evidence of individual buyer intent, relevance, locality, recency, duplicate and spam. Never invent names, contacts, messages, budgets, or leads.
6. Save qualifying signals to existing pipeline and actual enquiries to CRM; score with evidence/recency/location/need/budget/urgency where facts exist.
7. Generate localized organic content and post drafts; auto-publish only to authorized, connected channels and only when platform API permissions support it.
8. Capture form/connected-channel enquiries; notify owner; schedule compliant follow-up with consent and opt-out.
9. Continuously monitor provider health and retries, but source failure must be reported honestly; no fake fallback results.

## Google Business Profile / Maps / local search growth
- Audit: profile presence/claim state (only via authorized APIs/account or user-supplied link; do not impersonate or create duplicates).
- If a profile exists: propose/perform permitted updates to accurate categories, services, business description, hours, photos, products and posts after owner authorization.
- If absent: provide a guided create/claim workflow using Google-supported onboarding; owner account authorization and required verification remain mandatory. Do not promise profile creation or verification is automatic.
- Keyword plan: map local buyer phrases to actual products/services and locality. Use naturally in accurate service/product details and helpful content; never keyword-stuff business name or misrepresent services.
- Monitoring: report profile completion, content activity, available profile insights, actual calls/clicks/enquiries only when returned by authorized APIs. Never guarantee ranking, map pack position, leads or sales.
- Google API/OAuth, platform policy and access availability are setup dependencies. Keep disconnected state visible.

## Dashboard expectations
- Main status: engine active/paused; buyer-intent scans; potential signals; verified signals; actual enquiries; CRM follow-ups.
- Local Growth card: Google profile status (Not connected / Existing profile linked / Setup needed / Verification needed / Connected), audit tasks, accurate profile completeness, keyword/content draft queue.
- No fabricated metrics; zero remains zero. Keep owner-facing copy plain and minimal.
- Google profile integration UI must never imply the profile was created, edited, posted, or ranked until a real API/account action is confirmed.

## Implementation acceptance checks
- One click resumes/creates the existing business discovery configuration without duplicate configs or businesses.
- Business-specific buying queries include product/service/budget/local intent and are rotated.
- Scheduler and queue continue; no need for owner to manually select keywords/sources.
- Candidate research is not shown as a confirmed enquiry.
- Google profile disconnected state is clear; link/authorization/verification path is explicit.
- Existing CRM, content drafts, and scheduled discovery are preserved.
- Test no-results, provider failure, duplicate, non-buyer research article, genuine buyer signal, profile-not-connected, and profile-authorization-required states.
- Use preview deployment for UI review; production only after requested approval.

## Branch implementation started (2 Dec 2026)
- Branch: `urbanleads-growth-engine-upgrade` (not main/production).
- Dashboard: added a transparent Google Maps/local-growth status card; clearly says profile is not connected and authorization/verification is required. It is not yet an OAuth integration.
- Query builder: strengthened budget-intent query phrases for ₹500, ₹1,000 and ₹5,000 (plus Rs variants) within existing buyer-intent lanes; existing query lane count remains unchanged.
- Tests: added assertions for budget query variants. Tests have not yet been run in a local checkout; this branch is not deployed.
- Next implementation milestones: authorized Google Business Profile OAuth/API connection and status/claim/verification workflow; actual end-to-end one-click discovery/marketing orchestration and test coverage; preview deployment and smoke tests.
