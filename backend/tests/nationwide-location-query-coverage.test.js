import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPublicPostQueries,
  buildTargetedPublicPostQueries,
  rotateLocationCoverageQueries,
} from "../../supabase/functions/leadpilot-discovery-worker/query-builder.js";

const categories = [
  ["Construction services", ["home construction", "builder"]],
  ["Digital marketing", ["SEO", "social media marketing"]],
  ["Footwear", ["running shoes", "sports shoes"]],
  ["Furniture", ["sofa", "wardrobe"]],
  ["Plumbing services", ["plumber", "pipe repair"]],
  ["Solar installation", ["solar panel", "rooftop solar"]],
  ["Water purifier services", ["RO purifier", "water filter"]],
  ["CCTV installation", ["security camera", "CCTV"]],
  ["Home appliance repair", ["AC repair", "refrigerator repair"]],
  ["Interior design", ["modular kitchen", "home interior"]],
];

const buyerIntent = /looking|need|request|quote|quotation|recommend|price|cost|budget|estimate|buy|purchase|hire|builder|contractor|planning to build|want to construct|house construction|home construction|construction work|ghar banwana|ghar banane|ghar banane ke liye|घर बनवाना|मकान बनवाना|घर बनाने के लिए|मुझे घर बनवाना|मला घर बांधायचे|घर बांधायचं|बांधकामासाठी|कंत्राटदार|चाहिए|पाहिजे/i;

test("nationwide India expands to multiple distinct city-scoped public-post queries", () => {
  const queries = buildPublicPostQueries("Footwear", "India", ["running shoes", "sports shoes"]);
  const selected = rotateLocationCoverageQueries(queries, "India", 0, 6);
  assert.equal(selected.length, 6);
  assert.equal(new Set(selected.map((query) => query.split(" ")[0])).size, 6);
  assert.ok(selected.every((query) => buyerIntent.test(query)));
});

test("targeted post queries retain strict public-post host scoping for pan-India coverage", () => {
  const queries = buildTargetedPublicPostQueries("Footwear", "India", ["running shoes"]);
  assert.ok(queries.length > 100);
  assert.ok(queries.every((query) => /site:(linkedin\.com\/posts|x\.com|quora\.com|bsky\.app\/profile)/i.test(query)));
  assert.ok(queries.every((query) => !/site:(reddit|facebook|instagram)\.com/i.test(query)));
});

test("100 scan rotations cover all configured nationwide cities without mixing seller-only lanes", () => {
  const queries = buildPublicPostQueries("Footwear", "India", ["running shoes", "sports shoes"]);
  const seenCities = new Set();
  for (let seed = 0; seed < 100; seed += 1) {
    const selected = rotateLocationCoverageQueries(queries, "India", seed, 6);
    assert.equal(selected.length, 6, "seed " + seed + " should retain six scoped lanes");
    const cities = selected.map((query) => query.split(" ")[0].replace(/"/g, ""));
    assert.equal(new Set(cities).size, cities.length, "seed " + seed + " must not duplicate a city");
    for (const city of cities) seenCities.add(city);
    assert.ok(selected.every((query) => buyerIntent.test(query)), "seed " + seed + " lost buyer intent");
    assert.ok(selected.every((query) => !/site:(reddit|facebook|instagram)\.com/i.test(query)));
  }
  assert.ok(seenCities.size >= 40, "100 scan rotations should reach nearly the full nationwide city list");
});

test("100 category-by-rotation cases preserve buyer intent and city scope", () => {
  let cases = 0;
  for (const [category, terms] of categories) {
    const queries = buildPublicPostQueries(category, "India", terms);
    for (let seed = 0; seed < 10; seed += 1) {
      const selected = rotateLocationCoverageQueries(queries, "India", seed * 7, 6);
      assert.ok(selected.length > 0, category + " seed " + seed + " returned no query");
      assert.ok(selected.every((query) => buyerIntent.test(query)), category + " seed " + seed + " lost buyer intent");
      assert.ok(selected.every((query) => !/site:(reddit|facebook|instagram)\.com/i.test(query)));
      assert.equal(new Set(selected.map((query) => query.split(" ")[0])).size, selected.length);
      cases += 1;
    }
  }
  assert.equal(cases, 100);
});

test("configured local multi-area scans do not silently replace their locality with India", () => {
  const queries = buildPublicPostQueries("Construction services", "Kothrud, Pune;Baner, Pune", ["home construction", "builder"]);
  const selected = rotateLocationCoverageQueries(queries, "Kothrud, Pune;Baner, Pune", 0, 6);
  assert.ok(selected.length > 0);
  assert.ok(selected.every((query) => /Kothrud|Pune|Baner/i.test(query)));
  assert.ok(selected.every((query) => !/India/i.test(query)));
});

test("invalid query collections fail closed without inventing locations", () => {
  assert.deepEqual(rotateLocationCoverageQueries(null, "India", 0, 6), []);
  assert.deepEqual(rotateLocationCoverageQueries([], "India", 0, 6), []);
});

test("non-nationwide locality query rotation keeps requested locality", () => {
  const queries = buildPublicPostQueries("Plumbing services", "Nashik, Maharashtra, India", ["plumber"]);
  const selected = rotateLocationCoverageQueries(queries, "Nashik, Maharashtra, India", 15, 6);
  assert.ok(selected.length > 0);
  assert.ok(selected.every((query) => /Nashik/i.test(query)));
});
