import test from "node:test";
import assert from "node:assert/strict";
import {
  parseConfiguredSearchAreas,
  buildTargetedPublicPostQueries,
  queryCoversTargetArea,
  rotateLocationCoverageQueries,
} from "../../supabase/functions/leadpilot-discovery-worker/query-builder.js";

test("configured target areas support semicolon, pipe and newline separators with stable deduplication", () => {
  const areas = parseConfiguredSearchAreas("Baner, Pune, Maharashtra;Wakad, Pune, Maharashtra\nAndheri, Mumbai, Maharashtra|Baner, Pune, Maharashtra");
  assert.deepEqual(areas, ["Baner Pune", "Wakad Pune", "Andheri Mumbai"]);
});

test("targeted public-post queries cover every configured location and rotate one lane per area", () => {
  const area = "Baner, Pune, Maharashtra;Wakad, Pune, Maharashtra;Andheri, Mumbai, Maharashtra";
  const queries = buildTargetedPublicPostQueries("AC repair", area, ["air conditioner service"], ["split AC repair"]);
  const selected = rotateLocationCoverageQueries(queries, area, 3, 2);
  for (const target of ['"Baner Pune"', '"Wakad Pune"', '"Andheri Mumbai"']) {
    assert.ok(queries.some(query => query.startsWith(target)), target + " missing from full query set");
    assert.ok(selected.some(query => query.startsWith(target)), target + " missing from rotated scan");
  }
});

test("India-wide area matching accepts India-anchored searches but rejects foreign-only locations", () => {
  assert.equal(queryCoversTargetArea('"India" need an electrician site:linkedin.com/posts', "India"), true);
  assert.equal(queryCoversTargetArea('"London" need an electrician site:linkedin.com/posts', "India"), false);
});

test("targeted searches rotate through the business category and its configured service synonyms", () => {
  const queries = buildTargetedPublicPostQueries("Digital Marketing", "Pune, Maharashtra, India", ["SEO", "social media marketing"], ["Google Ads"]);
  const combined = queries.join(" ").toLowerCase();
  for (const term of ["seo", "social media marketing", "google ads"]) {
    assert.ok(combined.includes(term), "Missing query synonym: " + term);
  }
});
