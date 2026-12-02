import { scoreLead } from "./buyer-intent-scoring.ts";

Deno.test("generic information request is not scored as a strong buyer", () => {
  const result = scoreLead("Hi, please share more details and information about your services.", "9876543210", "buyer@example.com");
  if (result.buyerIntentDetected) throw new Error("Generic information request was misclassified as direct buying intent");
  if (result.score >= 40 || result.priority !== "Low") throw new Error("Generic enquiry should remain low intent");
});

Deno.test("detailed urgent purchase request receives a high score", () => {
  const result = scoreLead("I need 100 office chairs for my new Pune office, budget around Rs 50000, quotation today and delivery this week.", "9876543210", "buyer@example.com");
  if (!result.buyerIntentDetected) throw new Error("Direct purchase intent was not detected");
  if (result.score < 70 || result.priority !== "High") throw new Error("Detailed urgent purchase should be high priority");
});

Deno.test("Hindi home construction requirement is detected", () => {
  const result = scoreLead("मुझे पुणे में घर बनवाना है, बजट 20 लाख है, अगले हफ्ते quotation चाहिए।", "9876543210", "");
  if (!result.buyerIntentDetected) throw new Error("Hindi buyer intent was not detected");
  if (result.score < 70) throw new Error("Detailed Hindi requirement should be high priority");
});

Deno.test("contact details alone never create a high-intent lead", () => {
  const result = scoreLead("Hello, I am interested. Please call me.", "9876543210", "buyer@example.com");
  if (result.score >= 40) throw new Error("Contact details alone must not create a medium/high intent score");
});
