import test from "node:test";
import assert from "node:assert/strict";
import { buildTargetedPublicPostQueries, rotateLocationCoverageQueries } from "../../supabase/functions/leadpilot-discovery-worker/query-builder.js";
import { readFileSync } from "node:fs";

test("SearXNG uses concise location-first intent lanes and relies on strict URL policy after search", () => {
  const queries = buildTargetedPublicPostQueries(
    "Digital Marketing",
    "Pune, Maharashtra, India",
    ["digital marketing", "marketing agency", "SEO", "social media marketing"],
    ["Google Ads"],
  );
  assert.equal(queries.length, 48);
  assert.ok(queries.every(q => q.startsWith('"Pune"')));
  assert.ok(queries.some(q => q.includes("site:linkedin.com/posts")));
  assert.ok(queries.some(q => q.includes("site:x.com")));
  assert.ok(queries.some(q => q.includes("site:quora.com")));
  assert.ok(queries.some(q => q.includes("site:bsky.app/profile")));
  assert.ok(queries.every(q => !/site:(facebook|instagram|reddit)\.com/i.test(q)));
  assert.ok(queries.every(q => (q.match(/"/g)||[]).length === 2), "only the location phrase remains quoted; intent/category terms are unquoted");
  for (const phrase of ["need digital marketing", "need SEO services", "looking for marketing agency", "need social media manager"]) assert.ok(queries.some(q => q.includes(phrase)), "missing English intent lane: " + phrase);
  for (const phrase of ["मुझे digital marketing चाहिए", "मला digital marketing पाहिजे", "mujhe digital marketing chahiye", "mala digital marketing pahije"]) assert.ok(queries.some(q => q.includes(phrase)), "missing regional intent lane: " + phrase);
  assert.ok(queries.every(q => q.length <= 220), "provider queries must remain complete and under 220 characters");
  assert.ok(queries.every(q => !q.endsWith("-")), "queries must not end with a truncated exclusion");
});

test("targeted public-post queries cover every configured city", () => {
  const area = "Pune, Maharashtra, India; Mumbai, Maharashtra, India; Nashik, Maharashtra, India";
  const queries = buildTargetedPublicPostQueries("Footwear", area, ["shoes", "sports shoes"], []);
  const selected = rotateLocationCoverageQueries(queries, area, 2, 3);
  for (const city of ["Pune", "Mumbai", "Nashik"]) {
    assert.ok(selected.some(q => q.includes('"' + city + '"')), city + " not covered");
  }
});

test("production discovery worker actually uses the targeted query builder", () => {
  const source = readFileSync(
    new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url),
    "utf8",
  );
  assert.match(source, /buildTargetedPublicPostQueries/);
  assert.match(source, /selectBalancedPublicPostSearchQueries\\(targetedQueries,rotationSeed,3\\)/);
  assert.match(source, /buildPublicPostQueries\\(category,area,terms,biz\\.services\\|\\|\\[\\]\\)/);
  assert.match(source, /rotateLocationCoverageQueries\\(categoryBuyerQueries,area,rotationSeed,1\\)/);
  assert.match(source, /searxngQueries=\\[\\.\\.\\.balancedHostQueries,\\.\\.\\.categoryBuyerLane\\]\\.slice\\(0,4\\)/);
  assert.match(source, /provider_queries:\[\.\.\.searxngQueries,\.\.\.blueskyQueries\]/);
});


test("supplier-seeking buyer queries are included for wholesale and manufacturing businesses", () => {
  const queries = buildTargetedPublicPostQueries(
    "Industrial Manufacturing",
    "Pune, Maharashtra, India",
    ["industrial parts", "supplier", "bulk order", "manufacturer"],
    [],
  );
  assert.ok(queries.some(q => q.includes('need a supplier')));
  assert.ok(queries.some(q => q.includes('looking for a manufacturer')));
});
