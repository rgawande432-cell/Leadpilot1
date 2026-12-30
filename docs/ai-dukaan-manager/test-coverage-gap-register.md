# AI Dukaan Manager — assertion-level test coverage gap register

**Audit baseline:** `feat/ai-dukaan-manager-batch4` at `f8628266700f91541eb8724c575eb78100b0d28e`.
**Audit type:** static assertion/source inspection of tests and workflow wiring; not a new test execution.
**Field acceptance:** physical Android handset and authorized real-shop pilot remain **NOT VERIFIED**.
**Recovery counter:** **116/236**.

## 1. Method and evidence boundary

Reviewed the exact-baseline files:
- `ai-dukaan/PHYSICAL_ANDROID_TEST.md` (19 numbered physical-device cases).
- `docs/ai-dukaan-manager/final-acceptance-preparation.md`.
- `docs/ai-dukaan-manager/field-evidence-pilot-signoff-release-blockers.md`.
- `backend/tests/browser/voice-mobile.e2e.test.js` (48 named Playwright tests; 356 assertion calls).
- `backend/tests/duk-inventory-schema.test.js` (7 named tests; 26 assertion calls).
- `backend/tests/duk-shop-twin.test.js` (4 named tests; 17 assertion calls).
- Relevant disposable PostgreSQL SQL tests and the backend workflow that provisions PostgreSQL 17 and invokes them.

A test is counted as coverage only where its assertions check the named behavior or boundary. A test title, feature implementation, migration existing, mocked response, or workflow step alone is not proof of every real-world behavior. Browser tests use a stubbed Supabase client and Android-sized Chromium viewport; they cannot establish Android OS permission behavior, device speech services, TalkBack, real network radio behavior, or real shop acceptance.

## 2. Physical Android checklist — all 19 cases mapped

| # | Checklist case | Existing automated assertion evidence | Coverage judgement | Gap / priority |
|---:|---|---|---|---|
| 1 | Sign in; only own catalogue, suppliers, locations | Browser tests assert tenant filters for Shop Digital Twin, catalogue/locations, customer and collection reads; two-owner SQL adversarially rejects foreign-tenant writes and RPC access | Partial: simulated auth and query scoping; not physical sign-in or complete read matrix | G-01 P1 |
| 2 | English (India) spoken command becomes draft; no stock change | Browser locale test selects supported locales and parses localized commands; draft/confirmation test asserts no RPC before confirmation | Partial: command parsing and draft boundary, not Android speech-to-text quality | G-02 P1 |
| 3 | Hindi and Marathi spoken commands and correction | Same locale/parser test and fixtures with Hindi/Marathi product labels; no physical transcript recognition/correction assertion | Partial: text parsing only | G-02 P1 |
| 4 | Interrupt recognition; no posting RPC | Browser test asserts recognition session is stopped and no posting RPC occurs | Automated browser assertion present; OS speech interruption still untested | G-03 P1 |
| 5 | Deny microphone; actionable error and typed fallback | Browser tests cover unsupported microphone and announced microphone error with typed fallback | Partial: unsupported/error path; actual Android permission denial not simulated | G-04 P1 |
| 6 | Revoke microphone permission while page open | No assertion for Android Settings/site permission revocation during active session found | Not covered | G-04 P1 |
| 7 | Unchecked owner confirmation prevents stock mutation | Browser test asserts no RPC until confirmation checkbox is checked and Post is pressed; inventory schema test checks secure owner-checked posting | Direct automated assertion present | — |
| 8 | Confirm once; exactly one approved transaction and balance delta | Browser test asserts one RPC on repeated confirmation while pending; SQL inventory and concurrency tests exercise idempotent posting and ledger/balance behavior | Strong automated core coverage; no physical transaction reconciliation | G-05 P1 field gate |
| 9 | Stale session after draft blocks posting | Browser test changes signed-in state between draft and confirmation and asserts no stock mutation | Direct simulated-session assertion present | Physical auth refresh/device session behavior remains field gate |
| 10 | Network loss before posting; visible failure, no false success | Browser test injects rejected RPC and checks visible failure, preserved draft and no success; other retry tests cover server-committed response recovery | Partial: mocked rejection, not actual offline transport/browser reconnection | G-06 P1 |
| 11 | Reconcile ledger before retry; no duplicate | Browser retry tests plus SQL idempotency/concurrency coverage; SQL tests assert duplicate request behavior for selected stock operations | Partial: multiple workflows covered, not all operations/end-to-end offline recovery | G-06 P1 |
| 12 | Rotate portrait/landscape; controls remain reachable | Browser tests assert 393px viewport width equals document scroll width; no orientation rotation or reachability assertions found | Partial: narrow viewport only | G-07 P2 |
| 13 | TalkBack announces labels, confirmation, status and errors | No TalkBack/Android accessibility-service execution assertion found; Lighthouse accessibility audit is separate | Not covered on assistive technology | G-08 P1 |
| 14 | Shop Digital Twin contains only signed-in shop data | Browser tests assert business_id filters on twin reads and two-owner SQL tests deny cross-tenant access | Strong simulated tenant-scope coverage; physical account switching not tested | G-01 P1 field gate |
| 15 | Refresh twin repeatedly; no stock writes or ledger mutation | Browser tests assert twin is read-only and no table writes; Shop Twin unit tests cover aggregation | Direct browser assertion present; no real handset refresh session | — |
| 16 | Low-stock labels agree with reorder thresholds and inventory balance | Shop Twin unit tests assert low-stock counts and per-unit aggregation; browser tests check tenant-scoped low-stock view/acknowledgement | Partial: alert/read-model display; full threshold-to-ledger parity cases limited | G-09 P2 |
| 17 | Recent ledger correct; unavailable stock query errors, not fabricated zero | Unit tests check signed movement deltas, capped history and malformed quantity behavior; browser twin test asserts fail-closed on unreadable stock data | Partial: exact unavailable-query UI/ledger scenario should be asserted together | G-10 P1 |
| 18 | Long product name, Marathi text, large catalogue scroll | Browser test suite has localized product fixtures and multiple 393px no-horizontal-overflow checks; no explicit very-long-name/large-catalogue stress assertion identified | Partial | G-11 P2 |
| 19 | Estimated stock cost clearly labelled as estimate, not statutory valuation | Shop Twin unit test asserts estimatedInventoryCost numeric calculation; explicit disclaimer assertion not found in reviewed unit test excerpt | Calculation covered; wording/understanding not proven | G-12 P2 |

### Physical checklist conclusions

- **Direct browser/SQL coverage exists:** confirmation boundary, stale-session simulation, repeated-confirmation guard, read-only twin, tenant filters, selected idempotency and ledger behaviors.
- **Not established by automated browser CI:** real Android permission grant/deny/revoke, Android speech engine accuracy, actual network radio loss, TalkBack, device rotation.
- **No automated result clears the physical handset gate.**

## 3. Real-shop pilot scenarios — assertion-level mapping

| Pilot scenario | Existing assertions / test assets | Coverage judgement | Gap / priority |
|---|---|---|---|
| Two-owner/staff tenant isolation | `ai-dukaan-two-owner-rpc-security.sql`; browser assertions verify business_id filters for shop, customer and collections; schema tests check RLS and composite ownership constraints | Strong targeted negative SQL and simulated browser coverage; role/staff matrix and full read surface need review | G-13 P1 |
| Catalogue, SKU/barcode, units and counted opening stock | Inventory schema tests assert shop-scoped tables, composite business FKs, unique barcode and ledger protections; browser barcode lookup/import/onboarding tests assert shop scope and owner approval | Partial: schema and UI flows; no end-to-end signed physical count-to-opening-ledger reconciliation | G-14 P1 |
| Supplier PO, partial and final receipt | Browser tests assert partial then final receipt controls and immutable receipt history; batch 8/17/18 SQL tests cover PO lifecycle, status audit and receipt audit | Strong workflow-specific automation; supplier statement and physical delivery quantity reconciliation not represented as full pilot | G-15 P1 field gate |
| Sale, payment, partial payment and stock deduction | Integration SQL, sale audit/header/item, payment ledger and reconciliation SQL; browser tests check payment ledger, owner-confirmed write and sale statement | Strong component/integration coverage; no full day-in-shop cash/UPI settlement evidence | G-16 P1 field gate |
| Sale return and refund reconciliation | Batch 19, 27, 28 SQL and browser audit/refund/reconciliation assertions | Strong targeted coverage; cross-day return/refund/settlement close-out not shown as one end-to-end scenario | G-17 P1 |
| Stock count, transfer and adjustment with approval | Batch 12, 15, 16, 20, 21 SQL; browser tests for physical count confirmation, stale count rejection, transfer review/atomic post and audit views | Strong targeted RPC and UI checks; all three operations not unified in real-shop variance reconciliation | G-18 P1 field gate |
| Immutable ledger and before/after reconciliation | Inventory schema tests assert append-only ledger/nonnegative balance; batch-specific SQL and concurrency scripts cover several movement types | Strong selected database invariants; full business-day ledger-to-count reconciliation missing | G-19 P1 |
| Expiry lots, FEFO and no oversell | Batch 14 expiry security and batch 15 FEFO audit SQL; browser expiry registration and FEFO traceability tests | Strong targeted registration/allocation coverage; physical lot labels and actual picking/expiry handling not covered | G-20 P1 field gate |
| Low-stock thresholds and reorder suggestions | Shop Twin unit tests, low-stock acknowledgement SQL/browser tests and procurement/reorder tests | Partial: low-stock UI/read model and acknowledgement; owner-confirmed reorder-to-PO decision not a full scenario | G-21 P2 |
| Receivables, collections and aging | Browser tests assert tenant-scoped aging/worklist/promise/priority/recovery summaries; SQL collection lifecycle and batch 30–44 coverage | Strong read-model and selected lifecycle assertions; actual settlement of collection promises and cashbook close not demonstrated | G-22 P1 field gate |
| Voice and invoice/OCR remain draft until confirmed | Browser voice tests assert confirmation/no RPC, invoice OCR review, barcode lookup and buyer draft approval | Strong mocked browser draft boundary; OCR extraction accuracy, photo conditions and actual physical speech recognition not covered | G-23 P1 |
| Network loss, repeat tap, retry and idempotency | Browser tests assert duplicate click sends one RPC and rejected RPC preserves draft; SQL concurrency scripts cover stock posting, PO, returns, transfers and collections | Strong selected idempotency/concurrency coverage; actual offline/reconnect and ambiguous network commit on device remain untested | G-24 P1 |
| Day-close reconciliation | Sale reconciliation summary and per-sale statement assertions; collection/receivable summaries | No single test asserts opening stock + receipts − sales/returns/adjustments = closing stock and cash/payment/refund/receivable reconciliation in one close workflow | G-25 P1 |

## 4. Consolidated test-gap register

Priority describes the consequence of missing evidence/assertions, **not a confirmed product defect**. No field defect has been observed or reported in this audit.

| Gap ID | Missing or incomplete assertion/evidence | Priority | Required closure evidence |
|---|---|---|---|
| G-01 | Physical account/session sign-in and account-switch test on Android; tenant read isolation across all displayed records | P1 | Device run plus two-owner/staff test evidence |
| G-02 | Actual Android speech recognition quality for English/Hindi/Marathi, transcript correction and locale switching | P1 | Physical-device transcripts and reviewed expected phrases |
| G-03 | Android speech service interruption lifecycle and zero-post guarantee | P1 | Device capture plus RPC/ledger correlation |
| G-04 | Android OS/site microphone allow, deny and mid-session revoke lifecycle | P1 | Three permission-state handset runs |
| G-05 | One approved voice transaction reconciled to immutable ledger and exact before/after balance on handset | P1 | Test tenant ledger evidence and request/idempotency key |
| G-06 | Real offline/online transition and ambiguous commit recovery; retry only after authoritative reconciliation | P1 | Network interruption trace plus no-duplicate ledger proof |
| G-07 | Physical orientation changes, font scaling and focus/reachability | P2 | Portrait/landscape handset evidence |
| G-08 | TalkBack announcement order, labels, confirmation and errors | P1 | TalkBack session recording/checklist |
| G-09 | End-to-end reorder threshold → suggested quantity → owner decision → PO, reconciled to counted stock | P2 | Targeted assertion test and pilot comparison |
| G-10 | Exact unavailable stock read error UI paired with recent signed ledger history; no fabricated zero | P1 | Deterministic error-path browser test and ledger fixture |
| G-11 | Large catalogue and long multilingual names at high font scale without clipping or loss of controls | P2 | Stress fixture and responsive browser/device assertions |
| G-12 | User-visible estimated-cost disclaimer text and semantics | P2 | Exact text assertion and handset readability check |
| G-13 | Full staff-role matrix and cross-tenant read/write negative cases across all critical entities | P1 | Role matrix SQL tests and two-owner browser assertions |
| G-14 | Counted opening stock/import reconciles exactly to posted opening ledger | P1 | SQL integration test and signed pilot count sheet |
| G-15 | Physical supplier delivery quantities reconcile to PO ordered/received/outstanding and supplier statement | P1 | Scenario test and owner-signed receipt evidence |
| G-16 | End-to-end sale/payment/partial-payment reconciliation to cash/UPI settlement and stock deduction | P1 | Integrated SQL scenario and signed test-day close |
| G-17 | Sale return/refund reconciles across stock, sale statement, refund event and settlement | P1 | Integrated round-trip scenario and reconciliation |
| G-18 | Count, transfer and adjustment combine into a single audited variance review with owner authorization | P1 | Cross-operation integration assertions |
| G-19 | Complete business-day opening-to-closing stock and immutable movement reconciliation | P1 | Property/integration test with independent arithmetic |
| G-20 | FEFO behavior validated against physical lot picking and expired/near-expiry handling | P1 | Lot-level test plus supervised pilot observation |
| G-21 | Low-stock alert and reorder suggestion traced to PO draft with no auto-purchase | P2 | Owner-confirmed UI/SQL assertion |
| G-22 | Collection promise lifecycle reconciled to actual payment, outstanding balance and close | P1 | Integrated collection settlement test and signed evidence |
| G-23 | OCR extraction uncertainty, correction and no-write-before-confirmation on real photos; physical voice draft boundary | P1 | OCR fixture matrix plus device test |
| G-24 | Actual offline retry after server-commit/response-loss with same idempotency key across core posting workflows | P1 | Fault-injection concurrency suite and device network trace |
| G-25 | One integrated day-close assertion across stock, purchases, sales, returns, payments, refunds and receivables | P1 | Deterministic PostgreSQL end-to-end close test and owner reconciliation |

## 5. Defect versus coverage-gap handling

- This audit identified **coverage gaps**, not reproducible runtime defects. Do not create BUG entries or claim P0/P1 product defects from absence of tests alone.
- The P1/P2 labels above are test/release risk priorities. If a subsequent test reproduces incorrect behavior, create a defect with exact SHA, steps, expected/actual result, impact and evidence.
- Any confirmed cross-tenant leak, unauthorized posting, duplicate/missing stock or financial posting, immutable-ledger mutation, or owner-confirmation bypass is at least P1 and blocks acceptance; confirmed critical data exposure/corruption is P0.
- Do not downgrade a gap because a similarly named test exists; require assertions that cover the actual boundary and expected failure mode.

## 6. Recommended closure order

1. **P1 safety and integrity assertions:** G-10, G-13, G-14, G-16–G-19, G-22, G-24, G-25.
2. **P1 Android acceptance evidence:** G-01–G-08 and G-23. These require a physical handset; browser emulation cannot close them.
3. **P1 real-shop pilot evidence:** G-15, G-20 and the transaction reconciliation scenarios. Require explicit owner authorization and isolated synthetic/test tenant.
4. **P2 operational usability:** G-09, G-11, G-12 and G-21.

This ordering is a test plan only. No production database operation, migration, merge, deployment, DNS/Cloudflare change, paid API, external message, or real customer-data import is authorized.

## 7. Verification record

- Baseline branch HEAD was checked as `f8628266700f91541eb8724c575eb78100b0d28e` before preparing this register.
- The browser test file contains 48 named Playwright tests and 356 assertion calls at the audited baseline.
- The two unit-test files contain 11 named tests and 43 assertion calls combined.
- Prior green CI runs belong to parent code SHA `d05f4198ecbae49a3d05a0dace96c7b696aabdd2`, not this documentation-only baseline commit. They are supporting automated evidence, not a new execution on this SHA.
- No test was rerun in this audit. No physical Android or real-shop evidence was supplied or inferred.
- Recovery counter remains **116/236**.


## 8. P1 integrity-closure batch (2026-12-30)

Added `backend/tests/postgres/ai-dukaan-integrated-day-close.sql` and wired it into the PostgreSQL 17 disposable CI workflow. It creates synthetic fixtures for owner-counted opening stock, sale, partial payment, refund and sale return. It replays idempotency keys for opening receipt, payment, refund and sale return to simulate retry after an ambiguous committed response. Assertions cover stock balance/ledger arithmetic, source counts, net sales, net receipts, outstanding receivable and Owner B isolation of Owner A's stock, payment, refund and reconciliation, including foreign-owner refund RPC denial.

**Code issue corrected by additive migration:** the former `duk_sale_reconciliation_summary` calculated receivables from gross sale headers without subtracting posted sales returns. This could overstate outstanding receivables after a sale return. The replacement view appends return count/value and net sales, and calculates outstanding/credit against net sales and net receipts. Existing columns retain their original order.

**Targeted gap closure:** G-14, G-16, G-17, G-19, G-24 and G-25; expanded G-13. This does not close Android OS permission, speech-recognition, TalkBack, physical network-loss or real-shop field evidence gaps.

**Verification boundary:** no local PostgreSQL run was performed. Exact-SHA GitHub CI is the execution gate. Do not treat code or test presence as a passing result before those runs finish.


### Exact-SHA CI feedback and assertion correction

On the first run for `936cd0a56cf650624a7fe0dd2895ecd46b500666`, the new return-aware view migration applied successfully, but the existing Batch 28 test failed because it still asserted the old gross-sale receivable formula. The assertion has now been updated to independently sum posted sale-return line values, calculate net sales, and verify outstanding balance/customer credit against net sales. This preserves the stronger invariant rather than weakening or skipping the test. The integrated day-close test is later in the workflow and was skipped because the earlier smoke-test step stopped at this failure.


### Second exact-SHA CI feedback

The next backend run passed the full Batch 3/4/7/8 smoke-test step, including the updated Batch 28 reconciliation test. The concurrency step then failed because its concurrent reader also retained the old gross-sale formula. Updated that independent reader assertion to include posted sales-return line totals and compare outstanding/customer credit against net sales. No concurrency checks were removed or skipped. The new integrated day-close scenario remained downstream of this failure and had not yet executed at that point.


### Third exact-SHA CI feedback

The Batch 28 smoke test and reconciliation concurrency readers now passed. The integrated scenario then exposed fixture contamination: it used the shared CI owner business, whose aggregate summary already contained other integration-suite records. Isolated the new scenario in its own synthetic business owned by the existing CI test user, so its arithmetic assertions measure only its own opening receipt/sale/payment/refund/return records. This is a fixture-isolation correction; no product behavior was weakened.


## 9. P1 closure batch — stock reads, roles, stock operations, FEFO and collections

**Starting branch SHA:** `52e71a2efd0a5ec95228ad65ae98004b780c5365`.

This batch adds:
- G-10: Android-sized browser assertion that an unavailable stock-balance read blocks physical-count preparation, leaves no pending count/preview and never calls the posting RPC. Existing Shop Twin permission-denied coverage remains.
- G-13: expanded PostgreSQL privilege/read/write checks for anon, Owner A and Owner B across catalogue, locations, balances, movements, expiry lots and collection views; foreign transfer/count RPC denial.
- G-18: a disposable PostgreSQL integrated sequence for opening receipt, transfer, negative adjustment and physical count, asserting both location balances equal ledger movement sums, audit-event cardinality and idempotent retries.
- G-20: FEFO boundary test with expired, current-date and future lots; expired stock must not be consumed, current-date lot precedes future lot, and insufficient eligible lots must roll back the sale and leave lot quantities unchanged.
- G-22: stronger lifecycle assertions for payment-event totals, customer activity and fully settled per-sale receivable/promise allocation.

**Staff-role limitation:** inspection found no AI Dukaan staff/membership/role model in the branch schema or migration chain. Current authorization is business owner via `businesses.owner_user_id`, with service-role backend access. The new matrix tests the actual anon/authenticated owner/foreign-owner boundary; it does not invent a staff role or claim staff access is supported. G-13 remains partially open for a future staff membership model and role-specific policy matrix.

**Verification boundary:** assertions and fixtures are not acceptance evidence. Exact-SHA PostgreSQL 17 CI must pass. No production database, physical handset or real-shop test is performed.


### Exact-SHA CI feedback — browser read-error mock correction

The first run on `57b891ee4dc1e0d68cfb70891ae0b5647f2f2e46` passed the new PostgreSQL integrated stock operations/FEFO test, the expanded two-owner security test, the collection lifecycle assertions, and the existing PostgreSQL migration/concurrency suite. The new browser count-read test exposed a test-harness limitation: its Supabase `maybeSingle()` stub did not propagate configured `__tableErrors`, even though the normal query `then()` path did. Updated the mock to propagate the same injected read error for `maybeSingle()`. The application implementation itself already throws on a returned balance-read error before preparing a count; this correction makes the mock accurately exercise that branch. Browser E2E failed on this harness mismatch, so this SHA is not green; the corrected next SHA must rerun all exact-SHA workflows.


## 10. Staff authorization contract design and test-first boundary

At baseline `66cf731082432fc4b4cff326242313375949fc97`, the AI Dukaan schema contains no staff membership/role table. Existing table policies and SECURITY DEFINER RPCs authorize through `businesses.owner_user_id = auth.uid()`; the raw stock primitive is service_role-only. The proposed minimum role matrix is documented in `docs/ai-dukaan-manager/staff-authorization-contract.md`: owner, manager, operator and viewer, with revoked/foreign/anonymous and service-role boundaries.

An isolated transactional SQL contract fixture tests the proposed role matrix, RLS read/write behavior, negative RPC actions and tenant isolation. **It does not exercise the application tables or grant actual staff access.** G-13 remains open for application implementation and integration tests against a separately reviewed membership migration, helper, all owner-scoped policies and each SECURITY DEFINER RPC.

The same review records remaining G-10 device/network limitations; G-18 stale-count conflict, no-op count and payload mismatch cases; G-20 equal-expiry tie ordering, concurrent final-lot consumption and sale retry behavior; and G-22 overpayment/credit, refund/reopened balance and multi-promise allocation cases.
