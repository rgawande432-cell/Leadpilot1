import test from "node:test";
import assert from "node:assert/strict";
import { buildBlueskyRecallQueries, selectBlueskyRecallQueries } from "../../supabase/functions/leadpilot-discovery-worker/bluesky-recall-query-policy.js";

test("residential property developer profile gets home-buyer recall, not contractor procurement", () => {
  const q = buildBlueskyRecallQueries("real estate", [
    "construction", "residential construction", "home construction", "property development",
    "flat construction", "2BHK", "3BHK", "builder", "contractor",
  ], ["Construction", "development of flats"]);
  for (const phrase of [
    "looking to buy a flat", "need a 2bhk flat within budget",
    "looking for a 2bhk apartment", "ready possession flat required",
    "request a residential property site visit", "घर खरीदना है",
    "मुझे फ्लैट चाहिए", "घर घ्यायचे आहे", "मला 2bhk फ्लॅट पाहिजे",
    "ghar ghaycha aahe", "flat kharedi karaycha aahe",
  ]) assert.ok(q.includes(phrase), "missing residential buyer phrase: " + phrase);
  assert.ok(!q.some(x => /need contractor|need builder|house renovation|construction quote/i.test(x)));
  assert.equal(q.length, 16);
});

test("construction searches use short high-recall homeowner phrases", () => {
  const q = buildBlueskyRecallQueries("Construction services", ["home construction", "builder"]);
  assert.ok(q.includes("need builder"));
  assert.ok(q.includes("home construction quote"));
  assert.ok(q.includes("need contractor"));
  assert.ok(q.length >= 10);
});
test("construction search includes Hindi and Marathi buyer language", () => {
  const q = buildBlueskyRecallQueries("Construction services", ["builder"]);
  assert.ok(q.includes("ghar banwana hai"));
  assert.ok(q.includes("ghar bandhaycha aahe"));
  assert.ok(q.includes("मकान बनवाना है"));
  assert.ok(q.includes("घर बांधायचे आहे"));
});
test("digital marketing searches use short service-intent phrases", () => {
  const q = buildBlueskyRecallQueries("Digital marketing agency", ["SEO", "social media marketing"]);
  for (const term of ["need digital marketing", "looking for seo", "seo expert", "social media manager", "google ads manager"]) assert.ok(q.includes(term));
});
test("digital marketing includes localized query phrases", () => {
  const q = buildBlueskyRecallQueries("Digital marketing", ["SEO"]);
  assert.ok(q.includes("digital marketing chahiye"));
  assert.ok(q.includes("मुझे seo चाहिए"));
  assert.ok(q.includes("मला digital marketing पाहिजे"));
});
test("shoe category searches cover product and shop intent", () => {
  const q = buildBlueskyRecallQueries("Footwear", ["running shoes"]);
  assert.ok(q.includes("looking to buy shoes"));
  assert.ok(q.includes("need running shoes"));
  assert.ok(q.includes("recommend footwear shop"));
});
test("shoe category includes Hindi buyer queries", () => {
  const q = buildBlueskyRecallQueries("Shoes", ["footwear"]);
  assert.ok(q.includes("जूते खरीदने हैं"));
  assert.ok(q.includes("जूते चाहिए"));
});
test("B2B supplier and industrial procurement categories generate no B2C queries", () => {
  for (const category of ["Wholesale supplier", "Industrial Manufacturing", "Raw material distributor", "B2B procurement"]) {
    assert.deepEqual(buildBlueskyRecallQueries(category, ["industrial parts"]), []);
  }
});
test("generic services use dynamic business terms", () => {
  const q = buildBlueskyRecallQueries("Plumbing services", ["plumbing"]);
  assert.ok(q.includes("need plumbing"));
  assert.ok(q.includes("looking for plumbing"));
  assert.ok(q.includes("quote for plumbing"));
});
test("generic product categories include buy and price intents", () => {
  const q = buildBlueskyRecallQueries("Furniture", ["sofa"]);
  assert.ok(q.includes("looking to buy sofa"));
  assert.ok(q.includes("price of sofa"));
  assert.ok(q.includes("where to buy sofa"));
});
test("query generation is not hardcoded to Pune", () => {
  const q = buildBlueskyRecallQueries("Construction", ["builder"]);
  assert.ok(q.every(x => !/pune|india/i.test(x)));
});
test("location is checked from post evidence, not assumed from query", () => {
  const q = buildBlueskyRecallQueries("Construction", ["builder"]);
  assert.ok(q.every(x => !/\b(?:Mumbai|Delhi|Pune|India)\b/i.test(x)));
});
test("query output is bounded to sixteen unique entries", () => {
  const q = buildBlueskyRecallQueries("General service", ["service", "business", "company", "local", "shop"]);
  assert.ok(q.length <= 16);
  assert.equal(new Set(q).size, q.length);
});
test("query strings stay within the public search endpoint limit", () => {
  const q = buildBlueskyRecallQueries("Very long category name ".repeat(8), ["A very long service term ".repeat(8)]);
  assert.ok(q.every(x => x.length <= 90));
});
test("empty category and terms safely fall back", () => {
  const q = buildBlueskyRecallQueries("", [], []);
  assert.ok(q.length > 0);
  assert.ok(q.every(x => typeof x === "string" && x.length >= 3));
});
test("null and malformed inputs fail safely", () => {
  assert.doesNotThrow(() => buildBlueskyRecallQueries(null, null, {}));
  assert.deepEqual(selectBlueskyRecallQueries(null), []);
});
test("query rotation returns three by default", () => {
  const q = buildBlueskyRecallQueries("Construction", ["builder"]);
  assert.equal(selectBlueskyRecallQueries(q).length, 3);
});
test("query rotation is deterministic for the same seed", () => {
  const q = buildBlueskyRecallQueries("Construction", ["builder"]);
  assert.deepEqual(selectBlueskyRecallQueries(q, 4), selectBlueskyRecallQueries(q, 4));
});
test("query rotation explores a different lane for a changed seed", () => {
  const q = buildBlueskyRecallQueries("Construction", ["builder"]);
  assert.notDeepEqual(selectBlueskyRecallQueries(q, 0), selectBlueskyRecallQueries(q, 3));
});
test("query rotation wraps around the end of the query list", () => {
  const q = ["need builder", "need contractor", "home construction quote", "house renovation"];
  assert.deepEqual(selectBlueskyRecallQueries(q, 3, 3), ["house renovation", "need builder", "need contractor"]);
});
test("query rotation enforces a maximum of six requests", () => {
  const q = Array.from({ length: 20 }, (_, i) => "need service " + i);
  assert.equal(selectBlueskyRecallQueries(q, 0, 99).length, 6);
});
test("query rotation defaults invalid limits to three requests", () => {
  assert.equal(selectBlueskyRecallQueries(["need builder", "need contractor", "home construction quote", "house renovation"], 0, 0).length, 3);
});
test("query rotation handles negative seeds", () => {
  const q = ["need builder", "need contractor", "home construction quote"];
  assert.deepEqual(selectBlueskyRecallQueries(q, -1, 2), ["home construction quote", "need builder"]);
});
test("query rotation removes duplicates before selecting", () => {
  assert.deepEqual(selectBlueskyRecallQueries(["need builder", "need builder", "need contractor"], 0, 3), ["need builder", "need contractor"]);
});
test("query rotation handles non-array input", () => assert.deepEqual(selectBlueskyRecallQueries("need builder"), []));
test("all query lanes avoid boolean operators and search-site operators", () => {
  for (const category of ["Construction", "Digital marketing", "Shoes", "Plumbing", "Furniture", "Wholesale supplier"]) {
    const q = buildBlueskyRecallQueries(category, [category]);
    assert.ok(q.every(x => !/\bOR\b|site:/i.test(x)));
  }
});
test("category-specific query selection does not add irrelevant seller calls to consumer categories", () => {
  const q = buildBlueskyRecallQueries("Footwear", ["shoes"]);
  assert.ok(q.every(x => !/manufacturer|supplier|wholesale/i.test(x)));
});
test("buyer-side supplier queries are limited to sourcing categories", () => {
  const q = buildBlueskyRecallQueries("Plumbing services", ["plumber"]);
  assert.ok(q.every(x => !/manufacturer|supplier|wholesale/i.test(x)));
});
test("business terms are included when category is generic", () => {
  const q = buildBlueskyRecallQueries("Services", ["cctv installation"]);
  assert.ok(q.some(x => x.includes("cctv installation")));
});
test("regional query text is preserved without ASCII-only filtering", () => {
  const q = buildBlueskyRecallQueries("Construction", ["builder"]);
  assert.ok(q.some(x => /घर|मकान/.test(x)));
});
test("query output is stable and lowercased for Latin text", () => {
  const q = buildBlueskyRecallQueries("Digital Marketing", ["SEO"]);
  assert.ok(q.includes("need digital marketing"));
  assert.ok(q.every(x => x === x.toLowerCase() || /[\u0900-\u097f]/.test(x)));
});
test("seed values outside the list length remain safe", () => {
  const q = ["need builder", "need contractor", "home construction quote"];
  assert.equal(selectBlueskyRecallQueries(q, 1000000, 2).length, 2);
});
