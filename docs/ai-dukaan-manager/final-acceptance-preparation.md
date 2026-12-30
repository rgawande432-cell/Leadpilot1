# AI Dukaan Manager — final acceptance preparation

**Scope:** preparation and evidence capture only. This document does not certify a physical-device test, a real-shop pilot, production readiness, or deployment.

## Current automated evidence to attach
- Record the exact tested Git SHA and CI run URLs.
- The Android-sized Playwright run is browser emulation, not a physical Android handset.
- The mobile Lighthouse workflow must audit the branch-built static site and fail if a required page is missing.
- The production URL audit remains a separate post-deployment gate. Do not run it as a substitute for branch CI or claim production visibility from a local audit.

## Physical Android handset acceptance
Use the existing `ai-dukaan/PHYSICAL_ANDROID_TEST.md` checklist without weakening its safeguards. Record:
- Device make/model, Android version, Chrome version, test build SHA and HTTPS test URL.
- Microphone permission allowed, denied and revoked while the page is open.
- English (India), Hindi and Marathi speech transcript quality; manual corrections; typed fallback.
- Start/stop interruption, orientation changes, TalkBack announcements and small-screen layout.
- Draft-only behavior: no stock mutation until owner confirmation; stale session and network-loss cases must not produce duplicate postings.
- Before/after test-shop stock, immutable ledger entries and any redacted console/network errors.

**Pass rule:** every applicable checklist item is executed on a real handset and supported by recorded evidence. An Android-sized Playwright test cannot satisfy this gate.

## Real-shop acceptance scenarios
Run only with a separately authorized pilot shop, test tenant and test records. Do not use production customer/supplier data. The shop owner must supervise and approve all test transactions.

| Scenario | What the owner/operator verifies | Required evidence |
|---|---|---|
| Shop and staff isolation | Each account sees only its own shop, locations, suppliers, catalogue and customer records. | Two test-owner accounts, redacted screenshots, tenant-isolation test output. |
| Catalogue and opening stock | Product name, SKU/barcode, unit, location and opening quantity match a counted sample. | Signed sample count and catalogue export. |
| Supplier purchase and partial receipt | Ordered, received and outstanding quantities reconcile after partial and final receipt. | Test PO, receipt records and ledger reconciliation. |
| Sale, payment and refund | Sale lines, payment method, partial payment, return and refund reconcile to sale statement and stock ledger. | Test documents and reconciliation totals. |
| Stock count, transfer and adjustment | Owner confirmation is required; source and destination balances reconcile; historical ledger entries remain immutable. | Before/after count sheets and ledger rows. |
| Expiry and FEFO | Lot quantities and expiry dates are correct; allocation uses earliest eligible expiry and does not oversell lots. | Lot register and allocation evidence. |
| Low stock and collections | Thresholds and receivables match the test ledger; forecast is understood as an estimate, not guaranteed payment. | Reorder comparison and receivable reconciliation. |
| Voice and invoice assistance | English/Hindi/Marathi voice and invoice extraction create reviewable drafts; uncertain details are corrected before confirmation. | Draft screenshots, correction log and confirmation record. |
| Failure and recovery | Network loss, stale login, repeated taps and retry do not create duplicate or partial transactions. | Request IDs, ledger reconciliation and redacted error logs. |
| Day-close usability | Owner reconciles opening stock, purchases, sales, returns, payment collections and closing stock. | Owner-signed day-close sheet and discrepancy list. |

## Pilot acceptance sign-off
- [ ] Physical Android checklist completed on named device(s).
- [ ] Real-shop scenarios completed by an authorized shop owner.
- [ ] No unexplained stock, payment, refund or receivable discrepancy.
- [ ] No cross-tenant data visibility or unauthorized mutation.
- [ ] All drafts and owner-confirmation boundaries behaved as documented.
- [ ] Open defects, severity, reproduction steps and owner decision recorded.
- [ ] Separate production release review and explicit authorization completed before any deployment or production migration.

**Current status:** preparation template only. Physical handset acceptance and real-shop acceptance remain **not performed / not verified** by this change.