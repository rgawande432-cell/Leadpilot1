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
