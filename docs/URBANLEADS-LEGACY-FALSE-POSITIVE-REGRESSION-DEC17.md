# Legacy false-positive regression guard — Dec 17

## Production audit finding
The only row in `leadpilot_public_prospects` was a dismissed Reddit post titled “Real Estate Rant : r/pune”. Its text mentioned looking for a 2BHK property six months earlier and matched the broad business term “construction”. The row had score 100 but its linked signal was already marked `verification_status=rejected`. It was not a verified active buyer lead.

## Current pipeline safeguards verified in code
- Reddit URLs are not in the approved public customer-post URL allow-list.
- Publication freshness is required by the classifier; a historical post is classified as research with zero heuristic score.
- Qualification diagnostics reject stale, invalid, missing, and future publication dates.
- Prospect-to-CRM promotion separately requires human contact verification and explicit consent.
- Promotion policy never creates a CRM lead or sends outreach automatically.

## Regression coverage
Added 31 deterministic tests covering the exact legacy false-positive pattern, source allow-list behavior, stale-date handling, high-score bypass attempts, date provenance, contact verification, consent, and no-automatic-promotion guarantees.

## Safety
Tests and documentation only. No production rows are changed, no migration is applied, no lead is fabricated, and no outreach is sent.
