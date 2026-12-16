import test from "node:test";
import assert from "node:assert/strict";
import { qualificationRejectionReasons } from "../../supabase/functions/leadpilot-discovery-worker/qualification-diagnostics.js";

const passing = {
  item: { provider: "bluesky_public_search", published_at: "2026-12-16T10:00:00.000Z" },
  heuristic: { competitor: false, editorial: false, sellerPromotion: false, procurement: false, buyerRole: "customer_or_buyer", hasDirectIntent: true, intent: "explicit", matched: ["construction"], fresh: true, areaMatch: true },
  score: 82,
  aiItem: { intent_type: "explicit" },
  now: "2026-12-16T11:00:00.000Z",
};

test("does not reject a fully qualified potential buyer post", () => assert.deepEqual(qualificationRejectionReasons(passing), []));
test("reports independent competitor, stale and wrong-area reasons", () => {
  const reasons = qualificationRejectionReasons({ ...passing, heuristic: { ...passing.heuristic, competitor: true, intent: "research", fresh: false, areaMatch: false }, score: 0, aiItem: { intent_type: "research" } });
  for (const reason of ["competitor_or_directory", "no_explicit_buyer_intent", "missing_or_stale_publication_date", "target_area_not_matched", "score_below_70", "ai_classified_as_research"]) assert.ok(reasons.includes(reason));
});
test("identifies seller promotion and procurement", () => {
  const reasons = qualificationRejectionReasons({ ...passing, heuristic: { ...passing.heuristic, sellerPromotion: true, procurement: true, buyerRole: "seller_or_promotion", intent: "research", matched: [] }, score: 0 });
  for (const reason of ["seller_promotion", "labour_or_tender_procurement", "no_business_term_match"]) assert.ok(reasons.includes(reason));
});
test("rejects GDELT news provider", () => assert.ok(qualificationRejectionReasons({ ...passing, item: { provider: "gdelt" } }).includes("news_provider_not_allowed")));
test("rejects Google News RSS provider", () => assert.ok(qualificationRejectionReasons({ ...passing, item: { provider: "google_news_rss" } }).includes("news_provider_not_allowed")));
test("rejects Bing News RSS provider", () => assert.ok(qualificationRejectionReasons({ ...passing, item: { provider: "bing_news_rss" } }).includes("news_provider_not_allowed")));
test("reports missing direct buyer intent", () => assert.ok(qualificationRejectionReasons({ ...passing, heuristic: { ...passing.heuristic, hasDirectIntent: false } }).includes("no_direct_buyer_intent_evidence")));
test("does not report missing direct intent when evidence is true", () => assert.ok(!qualificationRejectionReasons(passing).includes("no_direct_buyer_intent_evidence")));
test("reports missing publication date", () => assert.ok(qualificationRejectionReasons({ ...passing, item: { provider: "bluesky_public_search" }, heuristic: { ...passing.heuristic, fresh: false } }).includes("missing_publication_date")));
test("reports invalid publication date", () => assert.ok(qualificationRejectionReasons({ ...passing, item: { date: "not-a-date" }, heuristic: { ...passing.heuristic, fresh: false } }).includes("invalid_publication_date")));
test("reports future publication date", () => assert.ok(qualificationRejectionReasons({ ...passing, item: { date: "2026-12-16T12:00:00Z" }, heuristic: { ...passing.heuristic, fresh: false } }).includes("future_publication_date")));
test("reports stale publication date", () => assert.ok(qualificationRejectionReasons({ ...passing, item: { date: "2026-12-01T12:00:00Z" }, heuristic: { ...passing.heuristic, fresh: false } }).includes("stale_publication_date")));
test("accepts score exactly at threshold", () => assert.ok(!qualificationRejectionReasons({ ...passing, score: 70 }).includes("score_below_70")));
test("rejects score immediately below threshold", () => assert.ok(qualificationRejectionReasons({ ...passing, score: 69.99 }).includes("score_below_70")));
test("rejects nonnumeric score", () => assert.ok(qualificationRejectionReasons({ ...passing, score: "unknown" }).includes("score_below_70")));
test("reports no matched business terms for empty array", () => assert.ok(qualificationRejectionReasons({ ...passing, heuristic: { ...passing.heuristic, matched: [] } }).includes("no_business_term_match")));
test("reports missing target area match", () => assert.ok(qualificationRejectionReasons({ ...passing, heuristic: { ...passing.heuristic, areaMatch: false } }).includes("target_area_not_matched")));
test("reports missing buyer role", () => assert.ok(qualificationRejectionReasons({ ...passing, heuristic: { ...passing.heuristic, buyerRole: null } }).includes("not_identified_as_customer")));
test("deduplicates repeated reason codes", () => {
  const reasons = qualificationRejectionReasons({ ...passing, heuristic: { ...passing.heuristic, fresh: false }, item: {} });
  assert.equal(new Set(reasons).size, reasons.length);
});
test("handles null input without throwing", () => assert.ok(qualificationRejectionReasons(null).includes("source_item_missing")));
test("handles array input without throwing", () => assert.ok(qualificationRejectionReasons([]).includes("heuristic_missing")));
test("reports missing source object", () => assert.ok(qualificationRejectionReasons({ ...passing, item: null }).includes("source_item_missing")));
test("reports missing heuristic object", () => assert.ok(qualificationRejectionReasons({ ...passing, heuristic: null }).includes("heuristic_missing")));
test("reports invalid diagnostic clock on freshness failure", () => assert.ok(qualificationRejectionReasons({ ...passing, now: "bad-clock", heuristic: { ...passing.heuristic, fresh: false } }).includes("qualification_clock_invalid")));
test("does not report invalid clock for already-fresh evidence", () => assert.ok(!qualificationRejectionReasons({ ...passing, now: "bad-clock" }).includes("qualification_clock_invalid")));
test("accepts question intent as buyer intent", () => assert.ok(!qualificationRejectionReasons({ ...passing, heuristic: { ...passing.heuristic, intent: "question" } }).includes("no_explicit_buyer_intent")));
test("rejects research intent", () => assert.ok(qualificationRejectionReasons({ ...passing, heuristic: { ...passing.heuristic, intent: "research" } }).includes("no_explicit_buyer_intent")));
test("does not treat AI explicit classification as a rejection", () => assert.ok(!qualificationRejectionReasons(passing).includes("ai_classified_as_research")));
test("does not treat AI question classification as research", () => assert.ok(!qualificationRejectionReasons({ ...passing, aiItem: { intent_type: "question" } }).includes("ai_classified_as_research")));
test("one hundred score-boundary inputs are deterministic", () => {
  for (let score = 0; score < 100; score++) {
    const reasons = qualificationRejectionReasons({ ...passing, score });
    assert.equal(reasons.includes("score_below_70"), score < 70, "score=" + score);
  }
});
test("one hundred dates before and after now classify consistently", () => {
  for (let offset = -50; offset < 50; offset++) {
    const date = new Date(Date.parse(passing.now) + offset * 60_000).toISOString();
    const reasons = qualificationRejectionReasons({ ...passing, item: { date }, heuristic: { ...passing.heuristic, fresh: false } });
    assert.equal(reasons.includes("future_publication_date"), offset > 0, "offset=" + offset);
    assert.equal(reasons.includes("stale_publication_date"), offset <= 0, "offset=" + offset);
  }
});

test("identifies editorial and research content separately", () => {
  const reasons = qualificationRejectionReasons({ ...passing, heuristic: { ...passing.heuristic, editorial: true } });
  assert.ok(reasons.includes("editorial_or_research_content"));
});

import { buildQualificationRejectionSample } from "../../supabase/functions/leadpilot-discovery-worker/qualification-diagnostics.js";

test("sample contains provider, host, date and reason codes only", () => {
  const sample = buildQualificationRejectionSample({ item: { provider: "bluesky_public_search", url: "https://bsky.app/profile/alice/post/123?email=private@example.com", date: "2026-12-16T10:00:00Z", title: "private buyer text" }, reasons: ["score_below_70", "score_below_70"] });
  assert.deepEqual(sample, { provider: "bluesky_public_search", source_host: "bsky.app", publication_date: "2026-12-16T10:00:00.000Z", reason_codes: ["score_below_70"] });
  assert.equal(JSON.stringify(sample).includes("private"), false);
  assert.equal(JSON.stringify(sample).includes("alice"), false);
  assert.equal(JSON.stringify(sample).includes("example.com"), false);
});
test("sample strips www and never stores URL query parameters", () => {
  const sample = buildQualificationRejectionSample({ item: { url: "https://www.x.com/person/status/123?utm_source=secret" }, reasons: ["seller_promotion"] });
  assert.equal(sample.source_host, "x.com");
  assert.equal(JSON.stringify(sample).includes("utm_source"), false);
});
test("sample rejects non-HTTPS source host", () => assert.equal(buildQualificationRejectionSample({ item: { url: "http://x.com/a/status/1" } }).source_host, "invalid_url"));
test("sample handles malformed URL", () => assert.equal(buildQualificationRejectionSample({ item: { url: "not a url" } }).source_host, "invalid_url"));
test("sample handles missing URL", () => assert.equal(buildQualificationRejectionSample({ item: {} }).source_host, "invalid_url"));
test("sample handles null input", () => assert.deepEqual(buildQualificationRejectionSample(null), { provider: "unknown", source_host: "invalid_url", publication_date: null, reason_codes: [] }));
test("sample handles array input", () => assert.equal(buildQualificationRejectionSample([]).provider, "unknown"));
test("sample ignores malformed item", () => assert.equal(buildQualificationRejectionSample({ item: [] }).provider, "unknown"));
test("sample ignores invalid date", () => assert.equal(buildQualificationRejectionSample({ item: { date: "bad" } }).publication_date, null));
test("sample normalizes valid date", () => assert.equal(buildQualificationRejectionSample({ item: { date: "2026-12-16" } }).publication_date, "2026-12-16T00:00:00.000Z"));
test("sample filters unsafe reason strings", () => assert.deepEqual(buildQualificationRejectionSample({ reasons: ["valid_code", "bad code", "x".repeat(65), 4] }).reason_codes, ["valid_code"]));
test("sample deduplicates reason codes", () => assert.deepEqual(buildQualificationRejectionSample({ reasons: ["a_code", "a_code", "b_code"] }).reason_codes, ["a_code", "b_code"]));
test("sample caps reason codes at twenty", () => assert.equal(buildQualificationRejectionSample({ reasons: Array.from({ length: 30 }, (_, i) => "reason_" + i) }).reason_codes.length, 20));
test("sample caps provider length", () => assert.equal(buildQualificationRejectionSample({ item: { provider: "a".repeat(100) } }).provider.length, 48));
test("sample normalizes provider characters", () => assert.equal(buildQualificationRejectionSample({ item: { provider: "X.com / public" } }).provider, "xcompublic"));
test("sample never emits title or description", () => {
  const sample = buildQualificationRejectionSample({ item: { title: "secret title", description: "secret body", url: "https://x.com/a/status/1" }, reasons: ["seller_promotion"] });
  assert.equal("title" in sample, false);
  assert.equal("description" in sample, false);
  assert.equal(JSON.stringify(sample).includes("secret"), false);
});
test("sample preserves multiple independent reason codes", () => assert.deepEqual(buildQualificationRejectionSample({ reasons: ["seller_promotion", "score_below_70", "target_area_not_matched"] }).reason_codes, ["seller_promotion", "score_below_70", "target_area_not_matched"]));
test("sample handles missing reasons", () => assert.deepEqual(buildQualificationRejectionSample({ item: {} }).reason_codes, []));
test("sample handles non-array reasons", () => assert.deepEqual(buildQualificationRejectionSample({ reasons: "score_below_70" }).reason_codes, []));
test("sample strips fragments and path identifiers by retaining host only", () => {
  const sample = buildQualificationRejectionSample({ item: { url: "https://x.com/user/status/123#fragment" } });
  assert.equal(sample.source_host, "x.com");
  assert.equal(JSON.stringify(sample).includes("123"), false);
});
test("sample output keys remain fixed", () => assert.deepEqual(Object.keys(buildQualificationRejectionSample({})), ["provider", "source_host", "publication_date", "reason_codes"]));
test("sample does not expose a raw URL field", () => assert.equal("url" in buildQualificationRejectionSample({ item: { url: "https://bsky.app/profile/a/post/1" } }), false));
test("sample uses invalid_url marker for javascript scheme", () => assert.equal(buildQualificationRejectionSample({ item: { url: "javascript:alert(1)" } }).source_host, "invalid_url"));
test("sample safely handles an extremely long URL", () => assert.equal(buildQualificationRejectionSample({ item: { url: "https://x.com/" + "a".repeat(5000) } }).source_host, "x.com"));
