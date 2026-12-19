import test from "node:test";
import assert from "node:assert/strict";
import {
  buildTargetedPublicPostQueries,
  rotateLocationCoverageQueries,
} from "../../supabase/functions/leadpilot-discovery-worker/query-builder.js";

const categories = [
  ["Construction services", ["home construction", "builder"]],
  ["Footwear", ["running shoes", "sports shoes"]],
  ["Furniture", ["sofa", "wardrobe"]],
  ["Plumbing services", ["plumber", "pipe repair"]],
  ["Solar installation", ["solar panel", "rooftop solar"]],
  ["Water purifier services", ["RO purifier", "water filter"]],
  ["CCTV installation", ["security camera", "CCTV"]],
  ["Home appliance repair", ["AC repair", "refrigerator repair"]],
  ["Interior design", ["modular kitchen", "home interior"]],
  ["Tuition classes", ["home tutor", "coaching"]],
];

const approvedHost = query => ["site:linkedin.com/posts", "site:x.com", "site:quora.com", "site:bsky.app/profile"].some(host => query.includes(host));
const buyerIntent = /looking|need|want|request|quote|quotation|price|budget|buy|purchase|hire|recommend|suggest|anyone|where can I find|service required|estimate|planning|build|construction work|house construction|contractor|ghar banwana|ghar banane|बांधकाम|कंत्राटदार|घर बांधायचं|घर बांधायचे|मकान बनवाना|मकान बनवाना है|घर बनवाना|मुझे घर बनवाना|चाहिए|पाहिजे|खरीदना है/i;

test("multi-area public-post queries preserve every explicitly configured locality", () => {
  const areas = "Pune, Maharashtra;Nashik, Maharashtra;Mumbai, Maharashtra";
  const queries = buildTargetedPublicPostQueries("Footwear", areas, ["running shoes"]);
  assert.ok(queries.length >= 12);
  for (const city of ["Pune", "Nashik", "Mumbai"]) {
    assert.ok(queries.some(query => query.startsWith('"'+city+'"')), city + " locality missing");
  }
  assert.ok(queries.every(query => approvedHost(query)));
  assert.ok(queries.every(query => !["site:reddit.com", "site:facebook.com", "site:instagram.com"].some(host => query.includes(host))));
});

test("rotating a multi-area query batch keeps one distinct locality lane per target", () => {
  const areas = "Pune, Maharashtra;Nashik, Maharashtra;Mumbai, Maharashtra";
  const queries = buildTargetedPublicPostQueries("Footwear", areas, ["running shoes"]);
  const selected = rotateLocationCoverageQueries(queries, areas, 1, 6);
  assert.equal(selected.length, 6);
  const cities = ["Pune", "Nashik", "Mumbai"].filter(city =>
    selected.some(query => query.startsWith('"'+city+'"'))
  );
  assert.equal(cities.length, 3);
  assert.ok(selected.every(query => buyerIntent.test(query)));
});

test("100 category-by-rotation cases retain buyer intent and approved host scoping", () => {
  let cases = 0;
  for (const [category, terms] of categories) {
    const queries = buildTargetedPublicPostQueries(category, "Pune, Maharashtra, India", terms);
    assert.ok(queries.length > 0, category + " must have consumer-intent query lanes");
    for (let seed = 0; seed < 10; seed += 1) {
      const selected = rotateLocationCoverageQueries(queries, "Pune, Maharashtra, India", seed * 7, 6);
      assert.ok(selected.length > 0, category + " seed " + seed + " returned no query");
      assert.ok(selected.every(query => query.startsWith('"Pune"')));
      assert.ok(selected.every(query => queries.includes(query)), category + " seed " + seed + " introduced an unapproved query");
      assert.ok(selected.every(query => terms.some(term => query.toLowerCase().includes(term.toLowerCase()))), category + " seed " + seed + " lost category intent");
      assert.ok(selected.every(query => approvedHost(query)));
      assert.ok(selected.every(query => !["site:reddit.com", "site:facebook.com", "site:instagram.com"].some(host => query.includes(host))));
      cases += 1;
    }
  }
  assert.equal(cases, 100);
});

test("marketing and wholesale B2B categories fail closed in public buyer-post query builder", () => {
  assert.deepEqual(buildTargetedPublicPostQueries("Digital marketing agency", "Pune", ["SEO"]), []);
  assert.deepEqual(buildTargetedPublicPostQueries("Wholesale supplier", "Pune", ["industrial parts"]), []);
});

test("non-nationwide local queries do not silently switch to India-wide scope", () => {
  const queries = buildTargetedPublicPostQueries("Plumbing services", "Nashik, Maharashtra, India", ["plumber"]);
  assert.ok(queries.length > 0);
  assert.ok(queries.every(query => query.startsWith('"Nashik"')));
  assert.ok(queries.every(query => !query.startsWith('"India"')));
});

test("invalid query collections fail closed without inventing locations", () => {
  assert.deepEqual(rotateLocationCoverageQueries(null, "India", 0, 6), []);
  assert.deepEqual(rotateLocationCoverageQueries([], "India", 0, 6), []);
});
