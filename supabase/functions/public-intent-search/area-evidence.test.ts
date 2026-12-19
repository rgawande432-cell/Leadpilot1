import { matchesRequestedArea } from "./area-evidence.ts";

const cases: Array<[string, string, boolean]> = [
  ["Need a plumber in Pune, Maharashtra.", "Pune, Maharashtra, India", true],
  ["Need a plumber in Maharashtra.", "Pune, Maharashtra, India", false],
  ["Puneet needs a plumber.", "Pune, Maharashtra", false],
  ["Need a plumber in Puneet Nagar.", "Pune, Maharashtra", false],
  ["Looking for a shop in New Delhi.", "New Delhi, Delhi, India", true],
  ["Looking for a shop in Delhi.", "New Delhi, Delhi, India", false],
  ["Need service in पुणे.", "Pune, Maharashtra", true],
  ["मला पुण्यात प्लंबर हवा आहे.", "Pune, Maharashtra", true],
  ["पुणेरी खाद्यसंस्कृती प्रसिद्ध आहे.", "Pune, Maharashtra", false],
  ["Need a shop in India.", "India", true],
];

for (const [source, area, expected] of cases) {
  Deno.test("area evidence: " + JSON.stringify(source), () => {
    if (matchesRequestedArea(source, area) !== expected) {
      throw new Error("Unexpected locality match for " + JSON.stringify({ source, area, expected }));
    }
  });
}
