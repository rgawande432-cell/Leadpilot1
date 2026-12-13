import test from "node:test";
import assert from "node:assert/strict";
import { deduplicatePublicPostCandidates } from "../../supabase/functions/leadpilot-discovery-worker/candidate-dedupe-policy.js";
import { classify } from "../../supabase/functions/leadpilot-discovery-worker/classifier.js";

for (const field of ["published_at", "publishedDate"]) {
  test(`provider ${field} survives candidate dedupe and reaches buyer freshness classification`, () => {
    const published = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const input = [{
      provider: "bluesky_public_search",
      url: "https://bsky.app/profile/buyer.example/post/3kabc123",
      title: "Need RO water purifier installation in Pune",
      description: "I need a water purifier installed at my home in Pune. Please share a quotation and service availability.",
      domain: "bsky.app",
      [field]: published,
    }];
    const result = deduplicatePublicPostCandidates(input);
    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].date, published);
    const item = result.items[0];
    const evidence = [item.title, item.description, item.domain, item.date].join(" — ");
    const heuristic = classify(evidence, ["RO", "water purifier"], "Pune", item.date, false);
    assert.equal(heuristic.fresh, true);
    assert.equal(heuristic.areaMatch, true);
    assert.equal(heuristic.hasDirectIntent, true);
    assert.notEqual(heuristic.intent, "research");
  });
}


test("fresh dated buyer post passes the final fail-closed qualification gate", () => {
  const published = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const input = [{
    provider: "bluesky_public_search",
    url: "https://bsky.app/profile/buyer.example/post/3kabc124",
    title: "Need RO water purifier installation in Pune",
    description: "I need a water purifier installed at my home in Pune. Please share a quotation and service availability.",
    domain: "bsky.app",
    published_at: published,
  }];
  const [item] = deduplicatePublicPostCandidates(input).items;
  const evidence = [item.title, item.description, item.domain, item.date].join(" — ");
  const heuristic = classify(evidence, ["RO", "water purifier"], "Pune", item.date, false);
  const { qualificationRejectionReasons } = require("../../supabase/functions/leadpilot-discovery-worker/qualification-diagnostics.js");
  const reasons = qualificationRejectionReasons({ item, heuristic, score: heuristic.score, now: Date.now() });
  assert.equal(heuristic.fresh, true);
  assert.equal(heuristic.intent, "explicit");
  assert.ok(heuristic.score >= 70);
  assert.deepEqual(reasons, []);
});
