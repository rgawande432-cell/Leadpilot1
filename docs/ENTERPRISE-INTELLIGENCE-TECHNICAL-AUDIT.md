# UrbanLeads Enterprise Intelligence — Technical Audit & Upgrade Plan

Audit date: 2026-12-07
Scope: existing UrbanBuying / UrbanLeads repository, current PR #91 branch, and connected Supabase project. This is an additive plan; it does not replace the lead-generation product.

## 1. Current architecture (verified)

- Frontend: existing responsive static HTML/CSS/JavaScript application in `index.html`; it uses the Supabase JavaScript client directly.
- Authentication and tenancy: Supabase Auth; business ownership is represented by `businesses.owner_user_id`; operational records are scoped by `business_id`.
- Data and background processing: Supabase Postgres, RLS, Storage-capable platform, scheduled Postgres jobs and Supabase Edge Functions.
- Existing discovery worker: `leadpilot-discovery-worker` is ACTIVE (version 120 at audit time). Other active functions include public business directory/profile, buyer request, submit lead, process discovery scan, provider status, content generation, creative generation, translation and public intent search.
- Existing backend tests: Node's built-in test runner via `backend/package.json` (`node --test tests/*.test.js`); worker code also uses Deno/TypeScript checks in CI.
- No separate Next.js or FastAPI application is currently evidenced in the repository's root/package layout. Do not migrate frameworks as part of this upgrade.

## 2. Existing product capabilities to preserve

- Business profile and public enquiry intake with consent/rate limiting.
- CRM leads, qualification/scoring, evidence notes, follow-up planner and notifications.
- Raw discovery results, intent signals, public prospects and discovery run/source diagnostics.
- Content Studio, Campaign Planner, growth opportunities/experiments and public business profile.
- Existing lead generation worker and its strict buyer-intent qualification gates.

The current database contains (snapshot at audit time): 4 business profiles, 0 CRM leads, 1,428 raw discovery results, 777 discovery runs, 5 intent signals, 1 public prospect, 6 growth opportunities, and 34 content drafts. These are database record counts, not evidence of successful lead conversion. No sample or synthetic customer/finance records were added.

## 3. Enterprise feature gap analysis

| Module | Current state | Required additive work |
|---|---|---|
| Finance / invoice intelligence | No invoice, purchase-order, payment or expense tables found in public schema | Secure document intake, extraction provenance, deterministic validation, duplicate detection, discrepancy review, expense summaries |
| Procurement intelligence | No supplier catalogue, procurement order or spend analytics schema found | PO/line-item model, price history, supplier comparison and explainable savings candidates |
| Payment risk | No payment ledger/approval workflow schema found | Duplicate-payment checks, anomaly evidence, reviewer queue and immutable approval audit |
| Supplier intelligence | No supplier performance model found | Supplier master, delivery/quality/price events and evidence-based score |
| Executive assistant | No company-scoped question/report layer found | Permission-filtered read models, citations to source records, safe report generation |
| Enterprise access | Existing business-owner RLS pattern exists; plan/role feature entitlements not yet verified as a complete capability | Explicit feature entitlements, role grants and server-side authorization |
| Document/OCR | No invoice document processing pipeline found in current application inventory | Open-source OCR/document parsers behind a quarantined, asynchronous processing boundary |

## 4. Security audit observations (live Supabase advisors)

- All 21 listed public tables had RLS enabled at audit time.
- Supabase Security Advisor reported five RLS-enabled tables with no policies: `urbanleads_buyer_request_attempts`, `urbanleads_buyer_request_matches`, `urbanleads_buyer_requests`, `urbanleads_social_connections`, and `urbanleads_social_oauth_states`. A live `information_schema.role_table_grants` check found grants only for `service_role` (no `anon` or `authenticated` table grants), consistent with server-only access. Keep this restrictive pattern; do not add client policies unless a reviewed use case requires them.
- Advisor reported two authenticated-callable SECURITY DEFINER functions: `leadpilot_engine_health(uuid)` and `save_verified_intent_as_prospect(uuid)`. Their current function bodies include explicit `auth.uid()` ownership checks. Preserve this protection; review grants and input/tenant isolation before any change.
- Advisor also reports leaked-password protection disabled. This is an Auth configuration item, not changed by this code batch.
- Performance advisor reported unused indexes. Do not drop them without workload evidence.
- Existing business and lead policies use `businesses.owner_user_id = auth.uid()` through the business foreign key. Enterprise tables must follow the same ownership chain or a stronger explicit tenant model.

## 5. Free/open-source technology policy

- Deterministic invoice validation and matching: in-repository JavaScript/TypeScript, no paid API.
- PDF text extraction: evaluate Apache PDFBox (Apache-2.0) or pdf.js (Apache-2.0) after checking runtime suitability.
- OCR: Tesseract (Apache-2.0) as the initial CPU-friendly option; PaddleOCR (Apache-2.0) only if hosting memory/CPU and model distribution are feasible.
- Spreadsheet import: evaluate SheetJS Community Edition / ExcelJS and verify exact package license/version before adding dependencies.
- Local model inference: Ollama is optional and self-hosted; model licenses, disk, RAM, CPU/GPU and hosting costs must be checked per model. Do not send company financial documents to an external paid AI API.
- Hosting: prefer existing Supabase resources for metadata and owner-scoped records. OCR/model compute must not be assumed free; benchmark before choosing a persistent service.

## 6. Target modular architecture

1. Existing Lead Intelligence (unchanged contract).
2. Demand Intelligence (public evidence only; unverified candidates never become CRM leads automatically).
3. Enterprise Finance Intelligence (document intake → extraction → validation → duplicate/discrepancy review).
4. Procurement Intelligence (PO and purchase line analysis).
5. Supplier Intelligence (delivery/quality/price evidence).
6. Risk Intelligence (explainable flags, not automatic financial action).
7. Executive Intelligence (permission-filtered reports and evidence-linked answers).
8. Automation Orchestrator (queued jobs, idempotency, retries, human approval).
9. Central dashboard with server-enforced entitlements.

Every module must accept a company/business scope, verify the authenticated user's membership server-side, and write an audit event for sensitive changes. Do not rely on frontend hiding as authorization.

## 7. Safe implementation sequence

- Phase A — preserve and finish PR #91 lead-owner improvements; run regression tests and preview checks.
- Phase B — add modular enterprise finance rules and tests without changing existing CRM/discovery tables.
- Phase C — design additive tenant-scoped schema for document metadata, extracted invoice fields, PO records, payment records, review events and audit logs. Create migration using the Supabase migration workflow; verify RLS, grants, constraints and cross-tenant denial tests before applying.
- Phase D — implement authenticated upload and private document storage; validate file size/type, hash, malware/quarantine policy, owner scope and retention.
- Phase E — implement open-source PDF/XLSX extraction and optional Tesseract OCR in an isolated worker; keep original files immutable and store extraction provenance/confidence.
- Phase F — add procurement/supplier/payment risk and approval workflows.
- Phase G — add evidence-linked executive reports and central dashboard.
- Phase H — end-to-end, cross-tenant, regression, mobile, operational and cost testing.

## 8. Non-negotiable controls

- No automatic payment, bank transfer, supplier order or external message.
- Human approval is required for payment and other irreversible financial actions.
- No fabricated invoices, suppliers, transactions, prices, savings or risk scores.
- Every flag must show its rule, source record and observed values.
- Keep original documents immutable; corrections are versioned/reviewable.
- No production deployment or live schema change without explicit approval.
- No paid API, credit-based search or paid automation dependency without explicit approval.
