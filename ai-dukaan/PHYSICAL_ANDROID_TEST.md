# AI Dukaan Manager — physical Android smoke test

This checklist is for a real Android phone. The CI Playwright suite uses Android-sized Chromium emulation only; it does **not** prove microphone permissions, Android speech services, or device-specific behavior.

## Safe test setup
- Use a non-production test shop and test inventory only, with an owner account authorized for that test tenant.
- Use a test deployment that contains the matching AI Dukaan migrations and current feature branch code. Do not apply these migrations to production as part of this checklist.
- Start with a known product, unit, location and supplier. Record the starting stock balance.
- Use a test-only transaction that can be reconciled and reversed by the test owner. Never use real customer or supplier records.

## Device and browser
- Android 10 or newer; Chrome current stable.
- Open the test URL over HTTPS (microphone access generally requires a secure context).
- In Android Settings, allow Chrome microphone permission. Confirm the site permission is also allowed.
- Test once with microphone permission allowed, once denied, and once with microphone permission revoked while the page is open.

## Test cases
1. Sign in as the test-shop owner. Confirm only that shop's catalogue, suppliers and locations appear.
2. Select English (India), speak “purchase 2 kg rice”, then stop speaking. Confirm the transcript is only a draft and the stock balance is unchanged.
3. Repeat in Hindi with “2 किलो चावल खरीदा”, and Marathi with “दोन किलो तांदूळ खरेदी”. Check transcript quality; manually correct any recognition variation before parsing.
4. Interrupt speech: tap Start speaking, then tap it again. Confirm the first recognition session stops, the UI remains responsive, and no stock RPC occurs.
5. Deny microphone permission. Confirm an actionable microphone error appears and typed-command fallback remains usable.
6. Disable microphone permission from Android site settings while the page is open, return to the page, and retry. Confirm no browser crash and typed fallback remains usable.
7. With a valid draft, leave owner confirmation unchecked. Tap Confirm and update stock. Confirm no mutation is made.
8. Check owner confirmation and tap Confirm and update stock once. Confirm exactly one transaction is recorded and stock changes by the approved quantity.
9. Prepare a second draft, check confirmation, then sign out in another tab before posting. Confirm the stale session is rejected and no transaction is written.
10. Simulate network loss before posting (airplane mode). Confirm a visible failure, no success message, and verify transaction history before any retry.
11. Restore connectivity. Reconcile the transaction ledger and balance before retrying; use the same draft only after confirming the first request did not commit.
12. Rotate the device and test portrait/landscape. Confirm controls remain reachable, no horizontal scrolling, and text remains readable.
13. Repeat using TalkBack. Confirm labels, confirmation wording, status updates and errors are announced.
14. Open Shop Digital Twin and confirm product, supplier, location and stock rows belong only to the signed-in test shop.
15. Refresh the Shop Digital Twin several times. Confirm stock balances and the immutable ledger remain unchanged and no stock-posting RPC is called.
16. Confirm low-stock labels agree with the test shop's reorder levels; compare displayed stock quantities with the inventory balance screen.
17. Confirm recent ledger entries show the correct product, location, movement type and signed quantity; check that an unavailable stock query displays an error instead of fabricated zero stock.
18. Test with a long product name, Marathi text and a large catalogue. Confirm the snapshot remains readable, does not overflow horizontally, and long lists can be scrolled.
19. Verify the displayed estimated stock cost is clearly labelled as an estimate based on current catalogue cost, not a tax, accounting, or statutory valuation.

## Evidence to record
- Device model, Android version, Chrome version and test build SHA.
- Microphone permission state and selected locale for each run.
- Whether transcript needed manual correction.
- Before/after stock balance and matching immutable ledger entries.
- Any console/network errors (redact tokens, email addresses and personal data).

Do not mark this checklist passed until it has been run on a physical device. Never post stock merely to test the microphone; use a dedicated test tenant and owner-approved test transaction.
