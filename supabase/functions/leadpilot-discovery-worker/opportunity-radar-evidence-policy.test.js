import test from "node:test";
import assert from "node:assert/strict";
import { filterOpportunityRadarEvidence } from "./opportunity-radar-evidence-policy.js";

const cities = [
  "Mumbai", "Delhi", "Bengaluru", "Chennai", "Hyderabad", "Kolkata", "Ahmedabad",
  "Jaipur", "Lucknow", "Nagpur", "Nashik", "Thane", "Pune", "Surat", "Indore",
  "Bhopal", "Kochi", "Coimbatore", "Vadodara", "Visakhapatnam",
];

test("radar admits source posts with exact configured city evidence", () => {
  for (const city of cities) {
    const result = filterOpportunityRadarEvidence(
      [{ title: "Need a local provider in " + city, description: "Please share a quotation." }],
      [{ city, state: "Maharashtra" }],
    );
    assert.equal(result.length, 1, city + " source evidence should be retained");
  }
});

test("radar never uses search query locality as a substitute for post locality", () => {
  const result = filterOpportunityRadarEvidence(
    [{ title: "Need a plumber urgently", description: "Please recommend someone.", query: '"Pune" plumber' }],
    [{ city: "Pune", state: "Maharashtra" }],
  );
  assert.equal(result.length, 0);
});

test("radar excludes state-only and country-only source text", () => {
  for (const title of ["Need service in Maharashtra", "Need service in India"]) {
    assert.equal(filterOpportunityRadarEvidence([{ title }], [{ city: "Pune", state: "Maharashtra" }]).length, 0);
  }
});

test("radar keeps all source posts for nationwide configurations without city constraints", () => {
  const rows = [{ title: "Need a provider" }, { title: "Looking for a quotation" }];
  assert.equal(filterOpportunityRadarEvidence(rows, []).length, 2);
});

test("radar uses title and description only, never provider query metadata", () => {
  const result = filterOpportunityRadarEvidence(
    [{ title: "Need a contractor", description: "Pune residents please advise", query: "Mumbai contractor" }],
    [{ city: "Mumbai", state: "Maharashtra" }],
  );
  assert.equal(result.length, 0);
});

test("radar preserves distinct source posts that independently match locality", () => {
  const result = filterOpportunityRadarEvidence(
    [{ title: "Need a builder Pune" }, { title: "Need a plumber Pune" }],
    [{ city: "Pune", state: "Maharashtra" }],
  );
  assert.equal(result.length, 2);
});

test("radar does not mutate candidate objects", () => {
  const input = [{ title: "Need a provider Pune", query: "other" }];
  const before = JSON.stringify(input);
  filterOpportunityRadarEvidence(input, [{ city: "Pune", state: "Maharashtra" }]);
  assert.equal(JSON.stringify(input), before);
});
