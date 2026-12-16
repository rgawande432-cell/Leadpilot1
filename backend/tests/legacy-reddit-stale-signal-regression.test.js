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

test("legacy Reddit post URL is not an approved customer-post source", () => assert.equal(isPublicCustomerPostUrl(legacyRedditUrl), false));
test("www Reddit host is rejected", () => assert.equal(isPublicCustomerPostUrl("https://www.reddit.com/r/pune/comments/abc/title/"), false));
test("bare Reddit host is rejected", () => assert.equal(isPublicCustomerPostUrl("https://reddit.com/r/pune/comments/abc/title/"), false));
test("Reddit query parameters do not bypass source policy", () => assert.equal(isPublicCustomerPostUrl(legacyRedditUrl + "?utm_source=x"), false));
test("Reddit comment URLs are rejected", () => assert.equal(isPublicCustomerPostUrl("https://www.reddit.com/r/pune/comments/abc/title/def/"), false));
test("HTTP Reddit URLs are rejected", () => assert.equal(isPublicCustomerPostUrl("http://reddit.com/r/pune/comments/abc/title/"), false));
test("approved Bluesky public post shape remains accepted", () => assert.equal(isPublicCustomerPostUrl("https://bsky.app/profile/example.com/post/abc123"), true));
test("approved X status shape remains accepted", () => assert.equal(isPublicCustomerPostUrl("https://x.com/example/status/123456"), true));
test("X profile URL remains rejected", () => assert.equal(isPublicCustomerPostUrl("https://x.com/example"), false));
test("LinkedIn profile URL remains rejected", () => assert.equal(isPublicCustomerPostUrl("https://www.linkedin.com/in/example"), false));
test("old real-estate post is not fresh", () => assert.equal(heuristic.fresh, false));
test("old real-estate post is classified as research, not explicit current demand", () => assert.equal(heuristic.intent, "research"));
test("old real-estate post receives zero heuristic score", () => assert.equal(heuristic.score, 0));
test("old real-estate post cannot set explicit buyer intent", () => assert.equal(heuristic.explicitIntent, false));
test("historical construction keyword match is not sufficient for qualification", () => assert.ok(heuristic.matched.includes("construction")));
test("legacy false positive is rejected for stale publication date", () => assert.ok(rejection.includes("stale_publication_date")));
test("legacy false positive is rejected for missing or stale publication date", () => assert.ok(rejection.includes("missing_or_stale_publication_date")));
test("legacy false positive is rejected for absent explicit current intent", () => assert.ok(rejection.includes("no_explicit_buyer_intent")));
test("legacy false positive is rejected for score below threshold", () => assert.ok(rejection.includes("score_below_70")));
test("a stale signal cannot be made fresh by a perfect supplied score", () => assert.equal(qualificationRejectionReasons({ item, heuristic, score: 100, now }).includes("stale_publication_date"), true));
test("invalid publication date remains rejected", () => {
  const invalid = { ...item, date: "not-a-date" };
  const h = classify(legacyText, ["construction"], "Pune", invalid.date, false);
  assert.ok(qualificationRejectionReasons({ item: invalid, heuristic: h, score: 100, now }).includes("invalid_publication_date"));
});
test("missing publication date remains rejected", () => {
  const missing = { ...item, date: "" };
  const h = classify(legacyText, ["construction"], "Pune", "", false);
  assert.ok(qualificationRejectionReasons({ item: missing, heuristic: h, score: 100, now }).includes("missing_publication_date"));
});
test("a source date after the qualification clock is rejected", () => {
  const future = { ...item, date: "2027-01-01T00:00:00.000Z" };
  const h = classify(legacyText, ["construction"], "Pune", future.date, false);
  assert.ok(qualificationRejectionReasons({ item: future, heuristic: h, score: 100, now }).includes("future_publication_date"));
});
test("signal date conversion preserves source publication date rather than crawl date", () => assert.equal(toSignalDate(oldDate, Date.parse(now)), "2023-05-25"));
test("invalid signal date is not invented", () => assert.equal(toSignalDate("unknown", Date.parse(now)), null));
test("dismissed historical prospect cannot pass promotion gate", () => {
  const result = evaluateProspectPromotion({ status: "dismissed", now, buyerIntentConfirmed: false });
  assert.equal(result.eligible, false);
  assert.ok(result.reasons.includes("contact_not_verified"));
});
test("historical prospect without human contact verification cannot promote", () => {
  const result = evaluateProspectPromotion({ status: "needs_contact_verification", now });
  assert.ok(result.reasons.includes("contact_not_verified"));
  assert.ok(result.reasons.includes("verification_method_missing_or_invalid"));
});
test("historical prospect without explicit consent cannot promote", () => {
  const result = evaluateProspectPromotion({ status: "contact_verified", now, contactVerificationMethod: "phone_call", contactVerifiedAt: "2026-12-10T00:00:00Z", contactEvidenceUrl: "https://example.com/contact", buyerIntentEvidenceUrl: legacyRedditUrl, buyerIntentConfirmed: true });
  assert.ok(result.reasons.includes("explicit_consent_not_granted"));
});
test("promotion policy never auto-creates CRM leads", () => assert.equal(evaluateProspectPromotion({ status: "dismissed", now }).createsCrmLead, false));
test("promotion policy never auto-sends outreach", () => assert.equal(evaluateProspectPromotion({ status: "dismissed", now }).sendsOutreach, false));
test("legacy Reddit post remains rejected even when its text contains a construction keyword", () => {
  assert.equal(isPublicCustomerPostUrl(item.url), false);
  assert.ok(rejection.includes("stale_publication_date"));
});
