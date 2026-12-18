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
  assert.ok(source.includes("targetedQueries.length?rotateLocationCoverageQueries(buildPublicPostQueries(category,area,terms,biz.services||[]),area,rotationSeed,1):[]"));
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


test("B2B-only business eligibility is checked before creating a discovery run or querying providers", () => {
  const source = readFileSync(
    new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url),
    "utf8",
  );
  const eligibility = source.indexOf("const eligibility=evaluateB2CDiscoveryEligibility({business:biz,category})");
  const skip = source.indexOf('lead_generation_status:"excluded_b2b_business_category"', eligibility);
  const runInsert = source.indexOf('admin.from("ai_discovery_runs").insert', eligibility);
  const providerSearch = source.indexOf("searchSearxngRawResults(query", eligibility);
  assert.ok(eligibility >= 0, "B2C eligibility check must be present");
  assert.ok(skip > eligibility && skip < runInsert, "B2B profiles must be skipped before run creation");
  assert.ok(providerSearch > runInsert, "provider search must occur only after eligibility");
});


test("residential property developers receive explicit home-buyer phrases without duplicated subject terms", () => {
  const queries = buildTargetedPublicPostQueries("real estate", "Pune", ["flat", "2BHK", "apartment"], ["residential flats", "2BHK apartments"]);
  for (const phrase of ["looking to buy a flat", "looking for a flat", "need a flat in my area", "looking for a 2BHK flat", "want to buy an apartment", "flat kharedi karaycha aahe", "ghar ghaycha aahe", "मुझे फ्लैट खरीदना है"]) {
    assert.ok(queries.some(query => query.includes(phrase)), "missing residential buyer phrase: " + phrase);
  }
  assert.ok(queries.every(query => !query.includes("flat flat")), "duplicate flat token found");
  assert.ok(queries.every(query => query.length <= 220), "provider query length exceeded");
});
