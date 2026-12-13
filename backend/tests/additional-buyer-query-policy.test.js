import test from "node:test";
import assert from "node:assert/strict";
import { buildAdditionalBuyerQueries } from "../../supabase/functions/leadpilot-discovery-worker/additional-buyer-query-policy.js";

const cases = [
  ["water purifier", ["need an RO water purifier for my home", "looking for water purifier installation", "request a water purifier service quote", "need RO filter replacement at home"]],
  ["CCTV security camera", ["need CCTV cameras for my home", "looking for CCTV installation service", "request a security camera quotation", "need CCTV maintenance for my office"]],
  ["broadband internet service", ["need a broadband connection at home", "looking for fiber internet in my area", "compare home Wi-Fi installation plans", "request an office internet connection quote"]],
  ["interior design", ["looking for an interior designer for my home", "need a modular kitchen quotation", "planning home interiors and need an estimate", "looking for an interior design consultation"]],
  ["appliance repair", ["need washing machine repair at home", "looking for refrigerator repair service", "need AC repair technician this week", "request a home appliance repair quote"]],
];

test("adds twenty category-specific buyer requests across five underserved service categories", () => {
  for (const [category, phrases] of cases) {
    const queries = buildAdditionalBuyerQueries(category, "Pune, Maharashtra", "bluesky");
    for (const phrase of phrases) assert.ok(queries.some((query) => query.includes(phrase)), category + " missing " + phrase);
  }
});

test("web query expansion covers all four already-approved public-post hosts", () => {
  const queries = buildAdditionalBuyerQueries("CCTV security camera", "Pune, Maharashtra");
  for (const host of ["linkedin.com/posts", "x.com", "quora.com", "bsky.app/profile"]) {
    assert.ok(queries.some((query) => query.includes("site:" + host)), "missing " + host);
  }
});

test("multi-city query packs preserve each configured location independently", () => {
  const queries = buildAdditionalBuyerQueries("water purifier", "Pune, Maharashtra;Nashik, Maharashtra");
  assert.ok(queries.some((query) => query.startsWith('"Pune" ')));
  assert.ok(queries.some((query) => query.startsWith('"Nashik" ')));
  assert.ok(queries.every((query) => !query.includes("Pune OR Nashik")));
});

test("web query expansion keeps buyer-noise exclusions and provider length bounds", () => {
  const queries = buildAdditionalBuyerQueries("interior design", "Baner, Pune, Maharashtra");
  assert.ok(queries.length > 0);
  assert.ok(queries.every((query) => query.length <= 220));
  assert.ok(queries.every((query) => query.includes("-jobs -careers -vacancies -recruitment")));
  assert.ok(queries.every((query) => query.includes('"Baner Pune"')));
});

test("Bluesky queries use plain text without web search operators", () => {
  const queries = buildAdditionalBuyerQueries("broadband internet service", "Pune;Mumbai", "bluesky");
  assert.ok(queries.length > 0);
  assert.ok(queries.every((query) => query.length <= 180));
  assert.ok(queries.every((query) => !/\bOR\b/i.test(query) && !/\bsite:/i.test(query) && !/[()]/.test(query)));
  assert.ok(queries.some((query) => query.startsWith("Pune ")));
  assert.ok(queries.some((query) => query.startsWith("Mumbai ")));
});

test("unmatched categories do not receive irrelevant category phrases", () => {
  assert.deepEqual(buildAdditionalBuyerQueries("footwear", "Pune"), []);
});
