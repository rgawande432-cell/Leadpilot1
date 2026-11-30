import test from "node:test";
import assert from "node:assert/strict";
import { buildDiscoveryQueries, chooseBusinessCategory, cleanBusinessTerms } from "../../supabase/functions/leadpilot-discovery-worker/query-builder.js";

test("generic niche label falls back to useful business type", () => {
  assert.equal(chooseBusinessCategory("Service", "Real Estate", ["construction building", "homes", "flats"]), "Real Estate");
});
test("generic keywords are removed from search terms", () => {
  assert.deepEqual(cleanBusinessTerms(["Service", "Pune", "construction building", "homes", "flats", "real estate"]), ["construction building", "homes", "flats", "real estate"]);
});
test("discovery queries avoid generic terms and retain local buyer intent", () => {
  const category = chooseBusinessCategory("Service", "Real Estate", ["construction building", "homes", "flats"]);
  const terms = cleanBusinessTerms(["Service", "Real Estate", "construction building", "homes", "flats"]);
  const queries = buildDiscoveryQueries(category, "Pune", terms);
  assert.equal(queries.length, 18);
  assert.ok(queries.every((q) => q.includes("Pune")));
  assert.ok(queries.some((q) => q.includes("looking for") && q.includes("quote")));
  assert.ok(queries.some((q) => q.includes("availability") && q.includes("booking")));
  assert.ok(queries.some((q) => q.includes("urgent") && q.includes("today")));
  assert.ok(queries.some((q) => q.includes("vendor") && q.includes("supplier")));
  assert.ok(queries.every((q) => !/\bService\b/i.test(q)));
});
test("category and queries fallback when all terms are generic", () => {
  assert.equal(chooseBusinessCategory("Service", "Retail", ["Shop"]), "Service");
  const queries = buildDiscoveryQueries("Service", "Pune", ["Service", "Shop"]);
  assert.ok(queries[0].includes("local business"));
  assert.equal(queries.length, 1);
});
