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


test("100-case India buyer-post pipeline matrix: approved post URL, dedupe, intent, freshness, and Indian locality", () => {
  const { matchIndiaLocationEvidence } = require("../../supabase/functions/leadpilot-discovery-worker/location-evidence-policy.js");
  const { isPublicCustomerPostUrl } = require("../../supabase/functions/leadpilot-discovery-worker/public-customer-post-policy.js");
  const categories = [
    "plumber","electrician","pest control service","home cleaning service","house painter",
    "waterproofing contractor","solar installer","packers and movers","car mechanic","bike mechanic",
    "wedding photographer","event planner","custom cake bakery","pet groomer","dental clinic",
    "physiotherapist","legal consultant","GST accountant","laundry service","security guard agency"
  ];
  const cities = ["Mumbai","Delhi","Pune","Bengaluru","Hyderabad"];
  let checked = 0;
  for (const category of categories) {
    for (const city of cities) {
      const published = new Date(Date.now() - 30 * 60 * 1000).toISOString();
      const slug = "3k" + String(checked + 100000).padStart(10, "0");
      const candidate = {
        provider: "bluesky_public_search",
        url: `https://bsky.app/profile/buyer.example/post/${slug}`,
        title: `Looking for a reliable ${category} in ${city}`,
        description: `I need a ${category} in ${city} for my personal requirement. Please share your quotation, availability and details.`,
        domain: "bsky.app",
        published_at: published
      };
      assert.equal(isPublicCustomerPostUrl(candidate.url), true, "post URL: " + candidate.url);
      const deduped = deduplicatePublicPostCandidates([candidate]);
      assert.equal(deduped.items.length, 1);
      const item = deduped.items[0];
      assert.equal(item.date, published);
      assert.equal(matchIndiaLocationEvidence(item.title + " " + item.description).matched, true);
      const evidence = [item.title, item.description, item.domain, item.date].join(" — ");
      const heuristic = classify(evidence, [category], "India", item.date, false);
      const reasons = qualificationRejectionReasons({ item, heuristic, score: heuristic.score, now: Date.now() });
      assert.equal(heuristic.fresh, true, category + " / " + city);
      assert.equal(heuristic.intent, "explicit", category + " / " + city);
      assert.ok(heuristic.matched.includes(category), category + " / " + city);
      assert.deepEqual(reasons, [], category + " / " + city);
      checked++;
    }
  }
  assert.equal(checked, 100);
});
