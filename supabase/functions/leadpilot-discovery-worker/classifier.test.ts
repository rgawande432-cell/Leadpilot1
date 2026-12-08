import { classify } from "./classifier.js";

const today = () => new Date().toISOString();
const terms = ["industrial valves"];
const area = "Pune, Maharashtra, India";

Deno.test("explicit RFQ from a buyer is a qualified buyer-intent candidate", () => {
  const result = classify(
    "RFQ for 500 industrial valves for our Pune facility. Please send quotations from qualified vendors.",
    terms, area, today(), false,
  );
  if (result.buyerRole !== "customer_or_buyer") throw new Error("RFQ buyer role was rejected");
  if (result.intent !== "explicit" || !result.explicitIntent) throw new Error("RFQ was not classified as explicit intent");
  if (result.score < 70) throw new Error("RFQ buyer score did not meet the candidate threshold");
});

Deno.test("buyer actively seeking a manufacturer remains eligible", () => {
  const result = classify(
    "Looking for a reliable manufacturer of industrial valves for our Pune plant. Need a quotation for 500 units.",
    terms, area, today(), false,
  );
  if (result.buyerRole !== "customer_or_buyer" || result.intent !== "explicit") {
    throw new Error("Buyer seeking a manufacturer was incorrectly rejected");
  }
});

Deno.test("supplier self-promotion is not classified as buyer demand", () => {
  const result = classify(
    "We are a supplier of industrial valves in Pune. Contact us for quotations and best prices.",
    terms, area, today(), false,
  );
  if (result.buyerRole !== "seller_or_promotion" || result.score !== 0) {
    throw new Error("Supplier promotion was incorrectly accepted");
  }
});

Deno.test("tender and labour recruitment remain excluded", () => {
  const tender = classify("Tender notice for industrial valves in Pune", terms, area, today(), false);
  const labour = classify("Need subcontractors and labour for industrial valves project in Pune", terms, area, today(), false);
  if (tender.score !== 0 || tender.buyerRole !== "vendor_or_procurement") {
    throw new Error("Tender notice was incorrectly accepted");
  }
  if (labour.score !== 0 || labour.buyerRole !== "vendor_or_procurement") {
    throw new Error("Labour recruitment was incorrectly accepted");
  }
});
