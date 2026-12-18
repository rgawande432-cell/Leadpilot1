import test from "node:test";
import assert from "node:assert/strict";
import { classify } from "../../supabase/functions/leadpilot-discovery-worker/classifier.js";
import { qualificationRejectionReasons } from "../../supabase/functions/leadpilot-discovery-worker/qualification-diagnostics.js";
import { isPublicCustomerPostUrl } from "../../supabase/functions/leadpilot-discovery-worker/public-customer-post-policy.js";
import { evaluateProspectPromotion } from "../../supabase/functions/leadpilot-discovery-worker/prospect-promotion-policy.js";
import { toSignalDate } from "../../supabase/functions/leadpilot-discovery-worker/signal-date-policy.js";

const legacyRedditUrl = "https://www.reddit.com/r/pune/comments/12zfwuj/real_estate_rant/";
const legacyText = "Six months back I started looking for 2BHK property in Pune. Seeing a lot of construction going on at all possible empty spaces I was sure that I will find something that suits my requirements soon. But alas!! Day by day it is becoming a pipe dream.";
const oldDate = "2023-05-25T00:00:00.000Z";
const now = "2026-12-17T00:00:00.000Z";
const item = { provider: "reddit_public_rss", url: legacyRedditUrl, title: "Real Estate Rant : r/pune - Reddit", description: legacyText, date: oldDate, domain: "reddit.com" };
const heuristic = classify(legacyText, ["construction"], "Pune", oldDate, false);
const rejection = qualificationRejectionReasons({ item, heuristic, score: heuristic.score, now });

test("legacy Reddit URL is not an approved customer-post source", () => assert.equal(isPublicCustomerPostUrl(legacyRedditUrl), false));
test("Reddit host variants and query parameters cannot bypass source policy", () => {
  for (const url of [legacyRedditUrl, "https://reddit.com/r/pune/comments/abc/title/", legacyRedditUrl + "?utm_source=x", "http://reddit.com/r/pune/comments/abc/title/"]) {
    assert.equal(isPublicCustomerPostUrl(url), false);
  }
});
test("approved Bluesky and X public post shapes remain accepted", () => {
  assert.equal(isPublicCustomerPostUrl("https://bsky.app/profile/example.com/post/abc123"), true);
  assert.equal(isPublicCustomerPostUrl("https://x.com/example/status/123456"), true);
});
test("profiles and LinkedIn profile URLs remain rejected", () => {
  assert.equal(isPublicCustomerPostUrl("https://x.com/example"), false);
  assert.equal(isPublicCustomerPostUrl("https://www.linkedin.com/in/example"), false);
});
test("old real-estate post is stale research, not current buyer demand", () => {
  assert.equal(heuristic.fresh, false);
  assert.equal(heuristic.intent, "research");
  assert.equal(heuristic.score, 0);
  assert.equal(heuristic.explicitIntent, false);
  assert.ok(heuristic.matched.includes("construction"));
});
test("legacy false positive is rejected for stale date and absent explicit intent", () => {
  assert.ok(rejection.includes("stale_publication_date"));
  assert.ok(rejection.includes("missing_or_stale_publication_date"));
  assert.ok(rejection.includes("no_explicit_buyer_intent"));
  assert.ok(rejection.includes("score_below_70"));
});
test("a perfect supplied score cannot make a stale post fresh", () => {
  assert.equal(qualificationRejectionReasons({ item, heuristic, score: 100, now }).includes("stale_publication_date"), true);
});
test("invalid, missing and future publication dates remain rejected", () => {
  for (const [date, reason] of [["not-a-date", "invalid_publication_date"], ["", "missing_publication_date"], ["2027-01-01T00:00:00.000Z", "future_publication_date"]]) {
    const candidate = { ...item, date };
    const h = classify(legacyText, ["construction"], "Pune", date, false);
    assert.ok(qualificationRejectionReasons({ item: candidate, heuristic: { ...h, fresh: false }, score: 100, now: Date.parse(now) }).includes(reason));
  }
});
test("signal date conversion preserves source date and rejects invalid dates", () => {
  assert.equal(toSignalDate(oldDate, Date.parse(now)), "2023-05-25");
  assert.equal(toSignalDate("unknown", Date.parse(now)), null);
});
test("dismissed or unverified historical prospects cannot be promoted", () => {
  const dismissed = evaluateProspectPromotion({ status: "dismissed", now, buyerIntentConfirmed: false });
  assert.equal(dismissed.eligible, false);
  assert.ok(dismissed.reasons.includes("contact_not_verified"));
  const unverified = evaluateProspectPromotion({ status: "needs_contact_verification", now });
  assert.ok(unverified.reasons.includes("contact_not_verified"));
  assert.ok(unverified.reasons.includes("verification_method_missing_or_invalid"));
});
test("verified contact without explicit consent cannot be promoted", () => {
  const result = evaluateProspectPromotion({ status: "contact_verified", now, contactVerificationMethod: "phone_call", contactVerifiedAt: "2026-12-10T00:00:00Z", contactEvidenceUrl: "https://example.com/contact", buyerIntentEvidenceUrl: legacyRedditUrl, buyerIntentConfirmed: true });
  assert.ok(result.reasons.includes("explicit_consent_not_granted"));
});
test("promotion policy never auto-creates CRM leads or sends outreach", () => {
  const result = evaluateProspectPromotion({ status: "dismissed", now });
  assert.equal(result.createsCrmLead, false);
  assert.equal(result.sendsOutreach, false);
});
