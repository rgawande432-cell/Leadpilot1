import { assertEquals, assert } from "jsr:@std/assert@1";
import { scoreBuyerRequest } from "./scoring.ts";

Deno.test("buyer request scores direct purchase with a valid budget and timeline", () => {
  const result = scoreBuyerRequest("Need 25 office chairs for my new office in Pune. Please share quotation.", "₹50,000", "This week");
  assert(result.score >= 70);
  assert(result.reasons.includes("Direct buying or service intent"));
  assert(result.reasons.includes("Usable budget amount provided"));
  assert(result.reasons.includes("Specific response timeline provided"));
  assert(result.reasons.includes("Explicit quantity or measurable requirement"));
});

Deno.test("Hindi service request receives buying intent points", () => {
  const result = scoreBuyerRequest("Pune mein ghar ke liye AC repair karwana hai, jaldi quotation bhejein.");
  assert(result.score >= 60);
  assert(result.reasons.includes("Direct buying or service intent"));
});

Deno.test("unrelated numbers such as model years are not treated as quantity", () => {
  const result = scoreBuyerRequest("Need AC repair for a 2026 model appliance.");
  assert(!result.reasons.includes("Explicit quantity or measurable requirement"));
});

Deno.test("plain numeric budget is accepted because the field is explicitly a budget", () => {
  const result = scoreBuyerRequest("Need an AC repair service at my home.", "5000", "");
  assert(result.reasons.includes("Usable budget amount provided"));
});

Deno.test("Rs and INR currency-prefixed budgets are recognized", () => {
  for (const budget of ["Rs. 5,000", "INR 5000", "₹ 5,000"]) {
    const result = scoreBuyerRequest("Need an AC repair service.", budget, "");
    assert(result.reasons.includes("Usable budget amount provided"));
  }
});

Deno.test("flexible or anytime is not scored as a specific timeline", () => {
  for (const timeline of ["Flexible", "Anytime", "Whenever possible"]) {
    const result = scoreBuyerRequest("Need an AC repair service.", "", timeline);
    assert(!result.reasons.includes("Specific response timeline provided"));
  }
});

Deno.test("unstructured budget and vague timeline do not receive extra points", () => {
  const result = scoreBuyerRequest("Need an AC repair service at my home.", "budget is good", "whenever possible");
  assert(!result.reasons.includes("Usable budget amount provided"));
  assert(!result.reasons.includes("Specific response timeline provided"));
});

Deno.test("valid budget ranges and relative timelines are recognized", () => {
  const result = scoreBuyerRequest("Need 4 office chairs and quotation.", "₹20,000–₹30,000", "Within 2 weeks");
  assert(result.reasons.includes("Usable budget amount provided"));
  assert(result.reasons.includes("Specific response timeline provided"));
});

Deno.test("scoring stays bounded and does not represent conversion probability", () => {
  const result = scoreBuyerRequest("Need urgent installation today, please call immediately", "₹1 lakh", "Today");
  assert(result.score <= 95);
  assert(result.score >= 45);
  assertEquals(typeof result.score, "number");
});
