import test from "node:test";
import assert from "node:assert/strict";
import { qualificationRejectionReasons } from "../../supabase/functions/leadpilot-discovery-worker/qualification-diagnostics.js";

const passing = {
  item: { provider: "bluesky_public_search" },
  heuristic: { competitor: false, editorial: false, sellerPromotion: false, procurement: false, buyerRole: "customer_or_buyer", intent: "explicit", matched: ["construction"], fresh: true, areaMatch: true },
  score: 82,
  aiItem: { intent_type: "explicit" },
};

test("does not reject a fully qualified potential buyer post", () => {
  assert.deepEqual(qualificationRejectionReasons(passing), []);
});

test("reports independent reasons for rejecting a competitor, stale, wrong-area post", () => {
  const reasons = qualificationRejectionReasons({
    item: { provider: "bluesky_public_search" },
    heuristic: { competitor: true, editorial: false, sellerPromotion: false, procurement: false, buyerRole: "competitor_or_directory", intent: "research", matched: ["construction"], fresh: false, areaMatch: false },
    score: 0,
    aiItem: { intent_type: "research" },
  });
  assert.ok(reasons.includes("competitor_or_directory"));
  assert.ok(reasons.includes("no_explicit_buyer_intent"));
  assert.ok(reasons.includes("missing_or_stale_publication_date"));
  assert.ok(reasons.includes("target_area_not_matched"));
  assert.ok(reasons.includes("score_below_70"));
  assert.ok(reasons.includes("ai_classified_as_research"));
});

test("identifies seller promotion and procurement without promoting either", () => {
  const reasons = qualificationRejectionReasons({
    item: { provider: "bluesky_public_search" },
    heuristic: { sellerPromotion: true, procurement: true, buyerRole: "seller_or_promotion", intent: "research", matched: [], fresh: true, areaMatch: true },
    score: 0,
  });
  assert.ok(reasons.includes("seller_promotion"));
  assert.ok(reasons.includes("labour_or_tender_procurement"));
  assert.ok(reasons.includes("no_business_term_match"));
});

test("never allows news providers through the prospect gate", () => {
  const reasons = qualificationRejectionReasons({
    item: { provider: "google_news_rss" },
    heuristic: passing.heuristic,
    score: 90,
  });
  assert.ok(reasons.includes("news_provider_not_allowed"));
});

test("reports when a post has no direct buyer-intent evidence", () => {
  const reasons = qualificationRejectionReasons({
    ...passing,
    heuristic: { ...passing.heuristic, hasDirectIntent: false },
  });
  assert.ok(reasons.includes("no_direct_buyer_intent_evidence"));
});

test("does not report missing direct intent for a qualified buyer post", () => {
  const reasons = qualificationRejectionReasons({
    ...passing,
    heuristic: { ...passing.heuristic, hasDirectIntent: true },
  });
  assert.ok(!reasons.includes("no_direct_buyer_intent_evidence"));
});

test("rejects an AI response with an unknown intent label instead of treating it as buyer intent", () => {
  const reasons = qualificationRejectionReasons({
    ...passing,
    aiItem: { intent_type: "maybe_buyer", relevance_score: 99 },
  });
  assert.ok(reasons.includes("ai_intent_type_invalid"));
});

test("accepts only documented AI buyer labels when all independent gates pass", () => {
  for (const intent_type of ["explicit", "question"]) {
    const reasons = qualificationRejectionReasons({
      ...passing,
      aiItem: { intent_type, relevance_score: 90 },
    });
    assert.deepEqual(reasons, []);
  }
});
