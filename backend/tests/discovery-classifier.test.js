import test from "node:test";
import assert from "node:assert/strict";
import { classify } from "../../supabase/functions/leadpilot-discovery-worker/classifier.js";

const terms = ["residential construction", "construction", "renovation"];
test("explicit local buyer request qualifies", () => {
  const result = classify("Looking for residential construction in Pune and need a quote for renovation", terms, "Pune", new Date().toISOString());
  assert.equal(result.intent, "explicit");
  assert.equal(result.areaMatch, true);
  assert.ok(result.score >= 70);
});
test("local recommendation question qualifies", () => {
  const result = classify("Can anyone recommend a construction company in Pune?", terms, "Pune", new Date().toISOString());
  assert.equal(result.intent, "question");
  assert.ok(result.score >= 70);
});
test("editorial listicle is rejected", () => {
  const result = classify("Top 10 construction companies in Pune", terms, "Pune", new Date().toISOString());
  assert.equal(result.intent, "research");
  assert.equal(result.score, 0);
});
test("area mismatch is rejected", () => {
  const result = classify("Looking for residential construction and need a quote in Mumbai", terms, "Pune", new Date().toISOString());
  assert.equal(result.intent, "research");
  assert.equal(result.areaMatch, false);
  assert.equal(result.score, 0);
});
test("stale evidence is rejected", () => {
  const stale = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const result = classify("Looking for residential construction and need a quote in Pune", terms, "Pune", stale);
  assert.equal(result.fresh, false);
  assert.equal(result.score, 0);
});
test("generic unrelated news is rejected", () => {
  const result = classify("Traffic update in Pune after a road closure", terms, "Pune", new Date().toISOString());
  assert.equal(result.intent, "research");
  assert.equal(result.score, 0);
});
test("no business term match is rejected", () => {
  const result = classify("Looking for a laptop and need a quote in Pune", terms, "Pune", new Date().toISOString());
  assert.equal(result.hasBusinessMatch, false);
  assert.equal(result.score, 0);
});
test("localized query context can qualify area even when article text omits it", () => {
  const result = classify("Looking for residential construction and need a quote", terms, "Pune", new Date().toISOString(), true);
  assert.equal(result.areaMatch, true);
  assert.equal(result.areaInEvidence, false);
  assert.equal(result.intent, "explicit");
  assert.ok(result.score >= 70);
});
test("localized query context does not override editorial research", () => {
  const result = classify("Top 10 residential construction tips and guide", terms, "Pune", new Date().toISOString(), true);
  assert.equal(result.intent, "research");
  assert.equal(result.score, 0);
});
