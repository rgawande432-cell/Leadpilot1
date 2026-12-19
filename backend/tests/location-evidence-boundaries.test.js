import test from "node:test";
import assert from "node:assert/strict";
import { matchSourceLocationEvidence } from "../../supabase/functions/leadpilot-discovery-worker/location-evidence-policy.js";

test("matches a city as a whole Latin-script term", () => {
  assert.equal(matchSourceLocationEvidence("Need a plumber in Pune", ["Pune, Maharashtra"]).matched, true);
});

test("does not match a city embedded in a longer Latin word", () => {
  assert.equal(matchSourceLocationEvidence("Puneet is looking for a contractor", ["Pune, Maharashtra"]).matched, false);
});

test("matches supported Marathi city aliases", () => {
  assert.equal(matchSourceLocationEvidence("मला पुण्यात घर बांधायचे आहे", ["Pune, Maharashtra"]).matched, true);
});

test("does not match a city alias embedded in a longer Devanagari word", () => {
  assert.equal(matchSourceLocationEvidence("पुणेरी खाद्यसंस्कृती प्रसिद्ध आहे", ["Pune, Maharashtra"]).matched, false);
});

test("matches explicit Pune neighbourhoods as locality evidence for a Pune service area", () => {
  const cases = ["Baner", "Wakad", "Hinjewadi", "Hinjawadi", "Kothrud", "Hadapsar", "Kharadi", "Viman Nagar", "Pimple Saudagar", "Magarpatta"];
  for (const locality of cases) {
    const result = matchSourceLocationEvidence("Looking for a home contractor in " + locality, ["Pune, Maharashtra"]);
    assert.equal(result.matched, true, locality);
    assert.equal(result.matches[0].evidence, "source_text_city_locality", locality);
    assert.equal(result.matches[0].city, "Pune", locality);
  }
});

test("matches Pune neighbourhood evidence in a Bluesky author bio with separate provenance", () => {
  const result = matchSourceLocationEvidence("Need a contractor for my house", ["Pune, Maharashtra"], "Homeowner from Kharadi");
  assert.equal(result.matched, true);
  assert.equal(result.matches[0].evidence, "author_profile_bio_city_locality");
});

test("does not apply Pune neighbourhood aliases to another configured city", () => {
  assert.equal(matchSourceLocationEvidence("Need a contractor in Baner", ["Mumbai, Maharashtra"]).matched, false);
});

test("does not accept Pune locality substrings embedded in longer words", () => {
  assert.equal(matchSourceLocationEvidence("Need a service in Wakadkar", ["Pune, Maharashtra"]).matched, false);
});

test("does not infer Pune locality from the search query or generic nearby wording", () => {
  assert.equal(matchSourceLocationEvidence("Looking for a contractor near my home", ["Pune, Maharashtra"]).matched, false);
});
