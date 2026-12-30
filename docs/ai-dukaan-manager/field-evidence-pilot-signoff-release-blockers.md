# AI Dukaan Manager — field evidence, pilot sign-off and release controls

**Document status:** templates prepared; no physical handset or real-shop acceptance is asserted.
**Baseline branch/SHA inspected:** `feat/ai-dukaan-manager-batch4` / `d05f4198ecbae49a3d05a0dace96c7b696aabdd2`.
**Recovery counter:** 116/236 (preserve; do not infer or reconstruct the missing manifest).

This record supplements `ai-dukaan/PHYSICAL_ANDROID_TEST.md` and `docs/ai-dukaan-manager/final-acceptance-preparation.md`. Keep completed evidence with the test build SHA. Redact credentials, personal data, phone numbers, access tokens and customer/supplier identifiers.

## 1. Physical Android handset evidence record

Create one record per physical device and test session. Mark an item Pass only after it is executed on the handset. Use N/A only with a written reason. Attach evidence IDs (not sensitive raw logs).

### Session identity
| Field | Record |
|---|---|
| Evidence/session ID | [ANDROID-YYYYMMDD-##] |
| Test date/time and timezone | [ ] |
| Tester and role | [ ] |
| Shop/test tenant ID (synthetic) | [ ] |
| Build SHA (full 40 chars) | [ ] |
| HTTPS test URL / deployment ID | [ ] |
| Device make and exact model | [ ] |
| Android version/build | [ ] |
| Chrome version | [ ] |
| Display size / font scale | [ ] |
| Network type and conditions | [ ] |
| Checklist version | [ai-dukaan/PHYSICAL_ANDROID_TEST.md] |

### Execution evidence
| Check | Result (Pass/Fail/Blocked/N/A) | Evidence ID / notes |
|---|---|---|
| Sign-in and shop-only catalogue, supplier and location visibility | [ ] | [ ] |
| Microphone permission allowed; site and Android permission confirmed | [ ] | [ ] |
| Microphone permission denied; actionable error and typed fallback | [ ] | [ ] |
| Permission revoked while page open; no crash; typed fallback | [ ] | [ ] |
| English (India) voice draft and transcript quality | [ ] | [ ] |
| Hindi voice draft and transcript quality | [ ] | [ ] |
| Marathi voice draft and transcript quality | [ ] | [ ] |
| Manual correction path and locale switching | [ ] | [ ] |
| Start/stop interruption; no posting RPC on interruption | [ ] | [ ] |
| Confirmation unchecked; no stock mutation | [ ] | [ ] |
| Owner confirmation checked; exactly one approved test posting | [ ] | [ ] |
| Stale session rejected; no write | [ ] | [ ] |
| Network loss; visible failure; no false success | [ ] | [ ] |
| Retry after ledger reconciliation; no duplicate | [ ] | [ ] |
| Portrait/landscape; no clipped or unreachable controls | [ ] | [ ] |
| TalkBack labels, confirmation, status and error announcements | [ ] | [ ] |
| Shop Digital Twin refresh is read-only; no fabricated zero stock | [ ] | [ ] |
| Low-stock threshold and ledger quantity agree | [ ] | [ ] |
| Long product name, Marathi text and large catalogue layout | [ ] | [ ] |
| Estimated stock cost labelled as estimate, not statutory valuation | [ ] | [ ] |

### Transaction and evidence reconciliation
| Item | Before | Approved test change | After | Evidence ID |
|---|---:|---:|---:|---|
| Test SKU / unit / location | [ ] | [ ] | [ ] | [ ] |
| Stock balance | [ ] | [ ] | [ ] | [ ] |
| Immutable ledger entry ID(s) | [ ] | [ ] | [ ] | [ ] |
| Posting/request/idempotency key | [ ] | [ ] | [ ] | [ ] |

**Handset session outcome:** [Not started / In progress / Pass / Fail / Blocked]

**Tester statement:** I executed the applicable checks on the named physical handset and the evidence above corresponds to the recorded build SHA.
- Tester name/signature/date: [ ]
- Independent reviewer/signature/date: [ ]
- Unresolved defects linked below: [ ]

A Playwright Android-sized browser run, desktop browser emulation, screenshot of a checklist, or Lighthouse result is not physical handset evidence.

## 2. Real-shop pilot record and owner sign-off

Use only a separately authorized pilot shop, isolated test tenant and synthetic/test records. Do not use production customer or supplier data. Do not connect real payment rails, send WhatsApp messages, or send buyer follow-ups during this acceptance exercise. The shop owner supervises and explicitly approves each test transaction.

### Pilot identity and authorization
| Field | Record |
|---|---|
| Pilot ID | [SHOP-PILOT-YYYYMMDD-##] |
| Shop/trading name (test alias) | [ ] |
| Authorized owner | [ ] |
| Owner authorization evidence ID/date | [ ] |
| Operator/tester | [ ] |
| Test tenant identifier | [ ] |
| Build SHA and test URL | [ ] |
| Pilot start/end | [ ] |
| Data set confirmation (synthetic) | [ ] |
| Rollback/reconciliation owner | [ ] |

### Scenario execution and reconciliation
| Scenario | Result | Evidence / reconciliation reference | Owner initials |
|---|---|---|---|
| Two-owner / staff tenant isolation | [ ] | [ ] | [ ] |
| Catalogue, SKU/barcode, units and counted opening stock | [ ] | [ ] | [ ] |
| Supplier PO, partial receipt and final outstanding quantity | [ ] | [ ] | [ ] |
| Sale, payment method, partial payment and stock deduction | [ ] | [ ] | [ ] |
| Sale return and refund reconciliation | [ ] | [ ] | [ ] |
| Stock count, transfer and adjustment with approval | [ ] | [ ] | [ ] |
| Immutable ledger and before/after balance reconciliation | [ ] | [ ] | [ ] |
| Expiry lots, FEFO allocation and no oversell | [ ] | [ ] | [ ] |
| Low-stock thresholds and reorder suggestion | [ ] | [ ] | [ ] |
| Receivables, collections and aging reconciliation | [ ] | [ ] | [ ] |
| Voice and invoice/OCR assistance remains draft until confirmed | [ ] | [ ] | [ ] |
| Network loss, repeat tap, retry and idempotency | [ ] | [ ] | [ ] |
| Day-close: opening + receipts - sales/returns/adjustments = closing | [ ] | [ ] | [ ] |

Record any discrepancy, even if later corrected. No unexplained stock, payment, refund, receivable or cross-tenant discrepancy may be waived as a routine usability issue.

### Pilot sign-off
- [ ] Owner authorization and isolated test tenant verified.
- [ ] All applicable scenarios executed and evidence attached.
- [ ] Stock and transaction ledgers reconcile with no unexplained variance.
- [ ] No cross-tenant visibility or unauthorized write observed.
- [ ] Draft-only and owner-confirmation boundaries verified.
- [ ] Defects entered in the defect register with severity and disposition.
- [ ] Data cleanup/retention plan completed for test records.
- [ ] Owner understands forecasts/reorder suggestions are estimates, not guarantees.
- [ ] Owner accepts the pilot scope and limitations stated below.

**Pilot disposition:** [Not started / In progress / Accepted with listed non-blockers / Rejected / Aborted]

**Open exceptions and explicit owner decision:** [ ]

Owner name/signature/date: [ ]
Operator name/signature/date: [ ]
Independent reviewer/signature/date: [ ]

Pilot acceptance is not production release approval. A pilot cannot authorize a production migration, deployment, customer-data import or external message sending.

## 3. Defect severity register

Create one row per reproducible defect. Link exact build SHA, test evidence, steps, expected/actual result and a redacted log. Severity is based on impact, not convenience.

| ID | First seen (SHA) | Area | Reproduction / expected vs actual | Impact / scope | Severity | Owner | Status | Fix SHA / retest evidence | Release disposition |
|---|---|---|---|---|---|---|---|---|---|
| [BUG-001] | [ ] | [ ] | [ ] | [ ] | [P0-P3] | [ ] | [Open] | [ ] | [Block/Accept/Defer] |

### Severity definitions and release policy
- **P0 — Critical:** confirmed data loss/corruption, cross-tenant disclosure, unauthorized financial/stock mutation, authentication bypass, material privacy/security breach, or widespread outage. Stop pilot, contain immediately, block all release. No waiver.
- **P1 — High:** core purchase/sale/return/receipt/stock/ledger/payment workflow incorrect; duplicate or missing posting; owner confirmation bypass; material reconciliation error; critical Android workflow unusable; security/privacy issue with credible exploitation. Block pilot acceptance and release until fixed and regression-tested.
- **P2 — Medium:** important feature degraded with safe workaround and no integrity/security impact (e.g., non-critical report or layout defect). Release only with documented workaround, owner approval and target fix; must not affect critical path.
- **P3 — Low:** cosmetic/minor copy or low-impact usability issue with no functional, accessibility-critical, privacy or data-integrity impact. May be scheduled with owner acknowledgement.

**Escalation rule:** if severity is uncertain, assign the higher plausible severity until evidence rules it out. Any defect touching tenant isolation, permissions, stock/financial integrity, immutable ledger, idempotency, privacy, or confirmation boundaries is at least P1 pending review.

## 4. Final release blocker matrix

This matrix records gates, evidence and status. Status is not inferred from code presence. Update only from verifiable evidence for the candidate SHA.

| Gate | Required evidence to clear | Current status at inspected SHA | Release effect |
|---|---|---|---|
| Exact source baseline | Branch ref and full candidate SHA re-fetched; reviewed diff | **Verified**: branch points to d05f4198ecbae49a3d05a0dace96c7b696aabdd2 | Necessary, not sufficient |
| Automated Quality | Green run whose head SHA equals candidate | **PASS** run 52731492085 on inspected SHA | Clear for this SHA only |
| Backend / PostgreSQL integration | Green run on candidate SHA; disposable PG17 service and listed AI Dukaan SQL tests | **PASS** run 52731492069 on inspected SHA; workflow includes PG17 and AI Dukaan SQL suite | Automated gate clear; not real-shop acceptance |
| Android-sized browser E2E | Green browser E2E job on candidate SHA | **PASS** inside run 52731492069; emulation only | Does not clear handset gate |
| Mobile Lighthouse | Green run on candidate SHA; branch-built local pages and accessibility gate | **PASS** run 52731492064 on inspected SHA; AI Dukaan landing accessibility 100 in saved artifact from this run | Does not prove production URL or device behavior |
| Physical Android handset | Completed section 1 with device/build evidence and independent review | **BLOCKED / NOT VERIFIED** — no handset evidence supplied | Blocks final acceptance |
| Real-shop pilot | Authorized owner, isolated test tenant, section 2 signed, reconciliations complete | **BLOCKED / NOT VERIFIED** — no pilot evidence supplied | Blocks pilot acceptance |
| P0/P1 defect disposition | Complete defect register; zero open P0/P1; regression evidence | **OPEN / NOT YET SIGNED OFF** | Blocks release |
| Security / tenant isolation | Current candidate tests plus reviewed authorization/RLS boundaries; no cross-tenant leakage | Automated security tests exist; field acceptance and final security sign-off remain **OPEN** | Blocks final release approval |
| Production migration readiness | Migration ordering, backup/PITR confirmation, exact production schema diff, disposable restore/rehearsal and rollback evidence | **NOT VERIFIED in this acceptance work** | Blocks production migration |
| Production deployment / URL audit | Separately authorized deployment and production URL Lighthouse/functional evidence | **NOT RUN / NOT AUTHORIZED** | Blocks production-live claim |
| Final release authorization | Explicit owner approval after all applicable blockers cleared | **PENDING** | Absolute release gate |

### CI evidence recorded for the inspected SHA
- Quality: https://github.com/rgawande432-cell/Leadpilot1/actions/runs/52731492085
- Backend and Android-sized browser E2E: https://github.com/rgawande432-cell/Leadpilot1/actions/runs/52731492069
- Mobile Lighthouse: https://github.com/rgawande432-cell/Leadpilot1/actions/runs/52731492064

These run links refer to SHA `d05f4198ecbae49a3d05a0dace96c7b696aabdd2`. If source changes, these results do not certify the new SHA.

## 5. Existing checklist and automated-test coverage reviewed

Existing physical-device checklist: `ai-dukaan/PHYSICAL_ANDROID_TEST.md` (19 numbered checks; includes permission allow/deny/revoke, English/Hindi/Marathi, interruption, confirmation guard, stale session, network loss/retry, orientation, TalkBack, Shop Digital Twin, ledger and estimated-cost disclaimer).

Existing acceptance prep: `docs/ai-dukaan-manager/final-acceptance-preparation.md` (real-shop scenarios and evidence expectations; this document adds fillable records and severity/release gates).

Existing relevant test assets in the inspected tree:
- `backend/tests/browser/voice-mobile.e2e.test.js` — Android-sized voice assistant browser E2E.
- `backend/tests/duk-inventory-schema.test.js` and `backend/tests/duk-shop-twin.test.js`.
- `backend/tests/postgres/ai-dukaan-integration.sql`, `ai-dukaan-two-owner-rpc-security.sql`, `ai-dukaan-buyer-draft-security.sql`, and batch-specific SQL coverage for inventory, transfers, expiry/FEFO, stock counts, procurement receipts, sales/returns, payments/refunds, reconciliation, customer accounts and collections.
- `.github/workflows/backend-lead-tests.yml` provisions PostgreSQL 17 and invokes the AI Dukaan SQL test files and browser E2E suite.
- `.github/workflows/lighthouse-mobile.yml` audits branch-built static pages and enforces the AI Dukaan landing accessibility threshold plus contrast, heading-order and target-size audits.
- `.github/workflows/lighthouse-production-post-deploy.yml` is a separate post-deployment gate; it is not evidence of a deployment having occurred.

This is a file/workflow inventory review, not a fresh execution of every individual test outside the cited green CI runs. The CI runs above are the exact-SHA execution evidence.

## 6. Non-negotiable release stop conditions

Do not merge, deploy, write to production databases, apply production migrations, change DNS/Cloudflare, enable paid APIs, send real OTP/WhatsApp/buyer messages, or import real customer/supplier data under this acceptance-preparation task. Do not represent branch-built Lighthouse as production availability. Do not mark handset/shop acceptance complete without signed, reproducible evidence. Keep recovery counter fixed at **116/236** until the exact original manifest and original snapshot are recovered.
