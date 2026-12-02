import { assertEquals, assert } from "jsr:@std/assert@1";
import { scoreBuyerRequest } from "./scoring.ts";

Deno.test("buyer request scores a direct purchase with budget and timeline strongly", () => {
  const result = scoreBuyerRequest("Need 25 office chairs for my new office in Pune. Please share quotation.", "₹50,000", "This week");
  assert(result.score >= 70);
  assert(result.reasons.includes("Direct buying or service intent"));
  assert(result.reasons.includes("Budget provided"));
});

Deno.test("Hindi service request receives buying intent points", () => {
  const result = scoreBuyerRequest("Pune mein ghar ke liye AC repair karwana hai, jaldi quotation bhejein.");
  assert(result.score >= 60);
  assert(result.reasons.includes("Direct buying or service intent"));
});

Deno.test("scoring stays bounded and does not invent a conversion probability", () => {
  const result = scoreBuyerRequest("Need urgent installation today, please call immediately", "₹1 lakh", "Today");
  assert(result.score <= 95);
  assert(result.score >= 45);
  assertEquals(typeof result.score, "number");
});
