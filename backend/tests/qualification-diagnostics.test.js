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

test("reports B2B supplier procurement as a separate rejection reason", () => {
  const reasons = qualificationRejectionReasons({
    item: { provider: "bluesky_public_search" },
    heuristic: { ...passing.heuristic, b2bProcurement: true, buyerRole: "business_procurement", hasDirectIntent: false, intent: "research" },
    score: 0,
  });
  assert.ok(reasons.includes("b2b_supplier_procurement"));
  assert.ok(reasons.includes("not_identified_as_customer"));
  assert.ok(reasons.includes("no_direct_buyer_intent_evidence"));
});

test("reports unknown AI intent labels instead of treating them as buyer evidence", () => {
  const reasons = qualificationRejectionReasons({ ...passing, aiItem: { intent_type: "lead" } });
  assert.ok(reasons.includes("ai_intent_type_invalid"));
});

test("accepts only documented AI intent labels", () => {
  for (const intent_type of ["explicit", "question", "research"]) {
    const reasons = qualificationRejectionReasons({ ...passing, aiItem: { intent_type } });
    assert.ok(!reasons.includes("ai_intent_type_invalid"));
  }
});


test("synthetic construction posts retain independent seller, business-term and locality rejection reasons", async () => {
  const { classify } = await import("../../supabase/functions/leadpilot-discovery-worker/classifier.js");
  const now = Date.parse("2026-12-22T12:00:00.000Z");
  const fresh = new Date(now - 60 * 60 * 1000).toISOString();

  const sellerText = "We provide house construction and contractor services in Pune. Contact us for a quote.";
  const seller = classify(sellerText, ["house construction", "contractor"], "Pune", fresh, false);
  const sellerReasons = qualificationRejectionReasons({
    item: { provider: "bluesky_public_search", date: fresh },
    heuristic: seller,
    score: seller.score,
    now,
  });
  assert.ok(sellerReasons.includes("seller_promotion"));
  assert.ok(sellerReasons.includes("not_identified_as_customer"));
  assert.ok(sellerReasons.includes("no_explicit_buyer_intent"));

  const missingTermText = "I am looking to hire someone in Pune for my own home.";
  const missingTerm = classify(missingTermText, ["house construction", "contractor"], "Pune", fresh, false);
  const missingTermReasons = qualificationRejectionReasons({
    item: { provider: "bluesky_public_search", date: fresh },
    heuristic: missingTerm,
    score: missingTerm.score,
    now,
  });
  assert.ok(missingTermReasons.includes("no_business_term_match"));

  const missingLocationText = "I need a home builder for my house construction and would like a quotation.";
  const missingLocation = classify(missingLocationText, ["house construction", "home builder"], "Pune", fresh, false);
  const missingLocationReasons = qualificationRejectionReasons({
    item: { provider: "bluesky_public_search", date: fresh },
    heuristic: missingLocation,
    score: missingLocation.score,
    locationEvidence: { required: true, matched: false },
    now,
  });
  assert.ok(missingLocationReasons.includes("target_area_not_matched"));
  assert.ok(missingLocationReasons.includes("source_location_not_found"));
});
