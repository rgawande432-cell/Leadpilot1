import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { calculateLeadPriorityScore } from "./lead-priority-score.js";

Deno.test("keeps priority unchanged when no additional buying evidence is stated", () => {
  const result = calculateLeadPriorityScore({ text: "Looking for a reliable AC repair service in Pune", baseScore: 78 });
  assertEquals(result.qualificationScore, 78);
  assertEquals(result.priorityScore, 78);
  assertEquals(result.signals, []);
});

Deno.test("adds points only for explicit urgency, budget, timeline, quantity and purchase action", () => {
  const result = calculateLeadPriorityScore({
    text: "Urgent: ready to purchase 40 units this week. Budget ₹25,000.",
    baseScore: 72,
  });
  assertEquals(result.qualificationScore, 72);
  assertEquals(result.priorityScore, 100);
  assertEquals(result.signalKeys, ["urgency", "budget", "nearTerm", "quantity", "purchaseAction"]);
});

Deno.test("does not infer budget from an unrelated number", () => {
  const result = calculateLeadPriorityScore({
    text: "I have 10 years of experience and need an electrician.",
    baseScore: 75,
  });
  assertEquals(result.priorityScore, 75);
  assertEquals(result.signalKeys, []);
});

Deno.test("caps priority at 100 without changing qualification score", () => {
  const result = calculateLeadPriorityScore({
    text: "Urgent today, budget ₹50,000, 100 pieces, ready to buy within 7 days.",
    baseScore: 96,
  });
  assertEquals(result.qualificationScore, 96);
  assertEquals(result.priorityScore, 100);
  assertEquals(result.bonus, 4);
});

Deno.test("supports INR written as Rs and quantity units", () => {
  const result = calculateLeadPriorityScore({
    text: "Budget Rs. 12,000. Need 25 pieces.",
    baseScore: 70,
  });
  assertEquals(result.signalKeys, ["budget", "quantity"]);
  assertEquals(result.priorityScore, 88);
});
