import test from "node:test";
import assert from "node:assert/strict";
import { buildTargetedPublicPostQueries, rotateLocationCoverageQueries } from "../../supabase/functions/leadpilot-discovery-worker/query-builder.js";
import { readFileSync } from "node:fs";

test("B2B marketing services never create B2C targeted public-post searches", () => {
  const queries = buildTargetedPublicPostQueries(
    "Digital Marketing",
    "Pune, Maharashtra, India",
    ["digital marketing", "marketing agency", "SEO", "social media marketing"],
    ["Google Ads"],
  );
  assert.deepEqual(queries, []);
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
  assert.ok(source.includes("selectBalancedPublicPostSearchQueries(targetedQueries,rotationSeed,3)"));
  assert.ok(source.includes("buildPublicPostQueries(category,area,terms,biz.services||[])"));
  assert.ok(source.includes("rotateLocationCoverageQueries(categoryBuyerQueries,area,rotationSeed,1)"));
  assert.ok(source.includes("searxngQueries=[...balancedHostQueries,...categoryBuyerLane].slice(0,4)"));
  assert.match(source, /provider_queries:\[\.\.\.searxngQueries,\.\.\.blueskyQueries\]/);
});


test("supplier, manufacturer and bulk procurement searches are excluded from B2C discovery", () => {
  const queries = buildTargetedPublicPostQueries(
    "Industrial Manufacturing",
    "Pune, Maharashtra, India",
    ["industrial parts", "supplier", "bulk order", "manufacturer"],
    [],
  );
  assert.deepEqual(queries, []);
});
