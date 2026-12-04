import test from "node:test";
import assert from "node:assert/strict";
import { classify } from "../../supabase/functions/leadpilot-discovery-worker/classifier.js";

const terms = ["residential construction", "construction", "renovation"];
const buyerPost = "Looking for residential construction in Pune and need a quote for renovation";

test("missing source publication date is never treated as fresh", () => {
  const result = classify(buyerPost, terms, "Pune", "");
  assert.equal(result.fresh, false);
  assert.equal(result.intent, "research");
  assert.equal(result.score, 0);
});

test("invalid source publication date is rejected", () => {
  const result = classify(buyerPost, terms, "Pune", "not-a-real-date");
  assert.equal(result.fresh, false);
  assert.equal(result.score, 0);
});

test("future-dated source posts are rejected", () => {
  const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const result = classify(buyerPost, terms, "Pune", future);
  assert.equal(result.fresh, false);
  assert.equal(result.score, 0);
});

test("source posts older than 21 days are rejected", () => {
  const old = new Date(Date.now() - 22 * 86400000).toISOString();
  const result = classify(buyerPost, terms, "Pune", old);
  assert.equal(result.fresh, false);
  assert.equal(result.score, 0);
});

test("recent source publication date can qualify when all buyer checks pass", () => {
  const recent = new Date(Date.now() - 2 * 86400000).toISOString();
  const result = classify(buyerPost, terms, "Pune", recent);
  assert.equal(result.fresh, true);
  assert.equal(result.intent, "explicit");
  assert.ok(result.score >= 70);
});
