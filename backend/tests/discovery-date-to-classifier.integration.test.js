import test from "node:test";
import assert from "node:assert/strict";
import { deduplicatePublicPostCandidates } from "../../supabase/functions/leadpilot-discovery-worker/candidate-dedupe-policy.js";
import { classify } from "../../supabase/functions/leadpilot-discovery-worker/classifier.js";
import { qualificationRejectionReasons } from "../../supabase/functions/leadpilot-discovery-worker/qualification-diagnostics.js";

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
  const reasons = qualificationRejectionReasons({ item, heuristic, score: heuristic.score, now: Date.now() });
  assert.equal(heuristic.fresh, true);
  assert.equal(heuristic.intent, "explicit");
  assert.ok(heuristic.score >= 70);
  assert.deepEqual(reasons, []);
});


test("India-wide target allows a fresh buyer post naming a city to reach final qualification", () => {
  const published = new Date(Date.now() - 45 * 60 * 1000).toISOString();
  const input = [{
    provider: "bluesky_public_search",
    url: "https://bsky.app/profile/buyer.example/post/3kindiawide001",
    title: "Need a plumber in Mumbai",
    description: "I need a plumber in Mumbai for a home repair. Please share a quotation and availability.",
    domain: "bsky.app",
    published_at: published,
  }];
  const [item] = deduplicatePublicPostCandidates(input).items;
  const evidence = [item.title, item.description, item.domain, item.date].join(" — ");
  const heuristic = classify(evidence, ["plumber"], "India", item.date, false);
  const reasons = qualificationRejectionReasons({ item, heuristic, score: heuristic.score, now: Date.now() });
  assert.equal(heuristic.areaMatch, true);
  assert.equal(heuristic.intent, "explicit");
  assert.ok(heuristic.score >= 70);
  assert.deepEqual(reasons, []);
});

test("India-wide target does not promote a seller advertisement into a prospect", () => {
  const published = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const item = {
    provider: "bluesky_public_search",
    url: "https://bsky.app/profile/vendor.example/post/3kindiawide002",
    title: "We provide plumbing services in Mumbai",
    description: "We provide plumbing services in Mumbai. Contact us for best prices.",
    domain: "bsky.app",
    date: published,
  };
  const heuristic = classify(item.title + " — " + item.description, ["plumbing"], "India", item.date, false);
  const reasons = qualificationRejectionReasons({ item, heuristic, score: heuristic.score, now: Date.now() });
  assert.equal(heuristic.buyerRole, "seller_or_promotion");
  assert.ok(reasons.includes("seller_promotion"));
  assert.ok(reasons.includes("no_explicit_buyer_intent"));
});

test("India-wide target still rejects missing publication dates", () => {
  const item = {
    provider: "bluesky_public_search",
    url: "https://bsky.app/profile/buyer.example/post/3kindiawide003",
    title: "Need a plumber in Mumbai",
    description: "Need a plumber in Mumbai. Please send a quotation.",
    domain: "bsky.app",
    date: "",
  };
  const heuristic = classify(item.title + " — " + item.description, ["plumber"], "India", item.date, false);
  const reasons = qualificationRejectionReasons({ item, heuristic, score: heuristic.score, now: Date.now() });
  assert.equal(heuristic.fresh, false);
  assert.ok(reasons.includes("missing_publication_date"));
  assert.ok(reasons.includes("score_below_70"));
});
