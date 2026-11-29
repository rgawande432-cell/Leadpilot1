import test from "node:test";
import assert from "node:assert/strict";
import { classify } from "./classifier.js";

const businessTerms = ["furniture"];
const area = "Pune";

test("explicit local buyer request qualifies", () => {
  const r = classify("Looking for furniture stores in Pune, need quote for wardrobes", businessTerms, area);
  assert.equal(r.intent, "explicit");
  assert.ok(r.score >= 70);
});
test("recommendation question qualifies", () => {
  const r = classify("Anyone recommend a furniture shop in Pune?", businessTerms, area);
  assert.equal(r.intent, "question");
  assert.ok(r.score >= 70);
});
test("editorial list is rejected", () => {
  const r = classify("Best furniture stores in Pune - top 10", businessTerms, area);
  assert.equal(r.intent, "research");
  assert.equal(r.score, 0);
});
test("unrelated news is rejected", () => {
  const r = classify("Breaking news: Pune weather update", businessTerms, area);
  assert.equal(r.intent, "research");
  assert.equal(r.score, 0);
});
test("wrong target area is rejected", () => {
  const r = classify("Looking for a furniture shop near Mumbai", businessTerms, area);
  assert.equal(r.intent, "research");
  assert.equal(r.score, 0);
});
test("generic business terms cannot qualify", () => {
  const r = classify("Looking for services in Pune", ["services"], area);
  assert.equal(r.intent, "research");
  assert.equal(r.score, 0);
});
test("stale dated signal is rejected", () => {
  const oldDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const r = classify("Looking for furniture stores in Pune, need quote", businessTerms, area, oldDate);
  assert.equal(r.intent, "research");
  assert.equal(r.score, 0);
});
