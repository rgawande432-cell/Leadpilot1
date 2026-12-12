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

Deno.test("missing, invalid, stale and future source dates never qualify", () => {
  const now = Date.now();
  const dates = [
    "",
    "not-a-real-publication-date",
    new Date(now - 22 * 86400000).toISOString(),
    new Date(now + 60 * 60 * 1000).toISOString(),
  ];
  for (const date of dates) {
    const result = classify(
      "Looking for industrial valves for our Pune factory. Please send a quotation.",
      terms, area, date, false,
    );
    if (result.fresh || result.score !== 0 || result.explicitIntent) {
      throw new Error("Untrusted publication date passed freshness gate: " + date);
    }
  }
});

Deno.test("discovery scan time cannot replace a missing source publication date", () => {
  const result = classify(
    "Need industrial valves for our Pune facility. Please share a price quotation.",
    terms, area, "", true,
  );
  if (result.fresh || result.score !== 0) {
    throw new Error("Missing publication date was treated as fresh because the query matched area");
  }
});

Deno.test("business terms require whole-token phrase evidence", () => {
  const falseMatch = classify(
    "Looking for back office furniture in Pune. Please share a quotation.",
    ["AC repair"], area, today(), false,
  );
  if (falseMatch.hasBusinessMatch || falseMatch.score !== 0) {
    throw new Error("AC repair matched the letters inside an unrelated phrase");
  }
  const trueMatch = classify(
    "Looking for AC repair service in Pune. Please share a quotation.",
    ["AC repair"], area, today(), false,
  );
  if (!trueMatch.hasBusinessMatch || !trueMatch.matched.includes("AC repair")) {
    throw new Error("Exact AC repair phrase was not matched");
  }
});

Deno.test("location evidence requires whole-token locality match", () => {
  const falseMatch = classify(
    "Looking for industrial valves in Puneville. Please send a quotation.",
    terms, "Pune, Maharashtra, India", today(), false,
  );
  if (falseMatch.areaInEvidence || falseMatch.score !== 0) {
    throw new Error("Pune was incorrectly matched inside Puneville");
  }
  const trueMatch = classify(
    "Looking for industrial valves in Pune. Please send a quotation.",
    terms, "Pune, Maharashtra, India", today(), false,
  );
  if (!trueMatch.areaInEvidence) throw new Error("Exact Pune location evidence was missed");
});

Deno.test("Hindi and Marathi construction buyer requests are detected without weakening freshness or location gates", () => {
  const constructionTerms = ["बांधकाम", "कंत्राटदार"];
  const marathi = classify(
    "Pune मध्ये घर बांधायचं आहे. बांधकामासाठी कंत्राटदार हवा, कृपया कोटेशन पाठवा.",
    constructionTerms, "Pune, Maharashtra, India", today(), false,
  );
  if (marathi.buyerRole !== "customer_or_buyer" || marathi.intent !== "explicit" || marathi.score < 70) {
    throw new Error("Marathi construction buyer request was not recognized");
  }
  const hindi = classify(
    "Pune में घर बनवाना है, निर्माण कार्य के लिए ठेकेदार चाहिए। कृपया कीमत बताएं।",
    ["निर्माण कार्य"], "Pune, Maharashtra, India", today(), false,
  );
  if (hindi.buyerRole !== "customer_or_buyer" || hindi.intent !== "explicit") {
    throw new Error("Hindi construction buyer request was not recognized");
  }
});

Deno.test("negated or already-resolved buyer requests never qualify as active demand", () => {
  for (const text of [
    "I am not looking for a builder in Pune.",
    "I no longer need a contractor in Pune.",
    "I already hired a builder in Pune.",
    "I already purchased the material in Pune.",
  ]) {
    const result = classify(text, ["builder", "contractor", "material"], "Pune, Maharashtra, India", today(), false);
    if (result.negatedOrResolved !== true || result.hasDirectIntent || result.score !== 0) {
      throw new Error("Resolved/negated intent incorrectly qualified: " + text);
    }
  }
});

Deno.test("seller promotions are not buyer enquiries even when category terms match", () => {
  const result = classify(
    "We provide construction services in Pune. Contact us for the best price.",
    ["construction", "builder"], "Pune, Maharashtra, India", today(), false,
  );
  if (result.buyerRole !== "seller_or_promotion" || result.score !== 0 || result.hasDirectIntent) {
    throw new Error("Seller promotion was incorrectly treated as buyer demand");
  }
});
