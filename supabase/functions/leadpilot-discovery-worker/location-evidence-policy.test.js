import { isExplicitIndianPincode, matchSourceLocationEvidence, parseIndianServiceAreas } from "./location-evidence-policy.js";

Deno.test("parses Indian city and state service areas without treating state as city", () => {
  const areas = parseIndianServiceAreas(["Pune, Maharashtra, India", "Mumbai, Maharashtra", "Pune, Maharashtra"]);
  if (areas.length !== 2 || areas[0].city !== "Pune" || areas[0].state !== "Maharashtra" || areas[1].city !== "Mumbai") {
    throw new Error("Indian service area parsing failed: " + JSON.stringify(areas));
  }
});

Deno.test("matches only explicit whole-city evidence in source text", () => {
  const yes = matchSourceLocationEvidence("Need a contractor in Pune for my new home.", ["Pune, Maharashtra"]);
  const no = matchSourceLocationEvidence("Need a contractor; Pune is not mentioned here: Puneet lives elsewhere.", ["Pune, Maharashtra"]);
  if (!yes.matched || yes.matches[0].evidence !== "source_text_exact_city" || no.matched) {
    throw new Error("Exact city evidence boundary matching failed");
  }
});

Deno.test("does not invent locality evidence from query context alone", () => {
  const result = matchSourceLocationEvidence("Looking for a civil contractor near my home.", ["Pune, Maharashtra"]);
  if (result.matched || result.reason !== "source_location_not_found") {
    throw new Error("Location must be present in source text to count as source evidence");
  }
});

Deno.test("extracts only explicit six-digit Indian pincodes", () => {
  if (isExplicitIndianPincode("Pune 411001") !== "411001") throw new Error("Valid pincode not detected");
  if (isExplicitIndianPincode("Pune 011001") !== null) throw new Error("Invalid leading-zero pincode accepted");
  if (isExplicitIndianPincode("Pune 41100") !== null) throw new Error("Short pincode accepted");
});


test("worker applies source-backed configured service-area evidence before qualification", async () => {
  const { readFile } = await import("node:fs/promises");
  const worker = await readFile(new URL("./index.ts", import.meta.url), "utf8");
  assert.match(worker, /parseIndianServiceAreas\(cfg\.area\|\|biz\.location\|\|""\)/);
  assert.match(worker, /matchSourceLocationEvidence\(\[item\.title,item\.description\]/);
  assert.match(worker, /source_location_not_found/);
  assert.match(worker, /queryAreaCovered/);
});
