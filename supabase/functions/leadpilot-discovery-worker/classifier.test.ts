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


// Recommendation-seeking questions are genuine buyer signals when category, date and locality evidence match.
Deno.test("recommendation request is recognized as buyer intent", () => {
 const result=classify("Any recommendations for home cleaning in Pune?",["home cleaning"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("where-can-I-find question is recognized as buyer intent", () => {
 const result=classify("Where can I find home cleaning services in Pune?",["home cleaning"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("which-provider question is recognized as buyer intent", () => {
 const result=classify("Which service provider can handle home cleaning in Pune?",["home cleaning"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("shop recommendation question is recognized as buyer intent", () => {
 const result=classify("Can anyone recommend a reliable furniture shop in Pune?",["furniture"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("local clinic question is recognized as buyer intent", () => {
 const result=classify("Does anyone know a good dental clinic in Pune?",["dental clinic"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("doctor recommendation question is recognized as buyer intent", () => {
 const result=classify("Please recommend a doctor in Pune for a consultation.",["doctor"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("rental property question is recognized as buyer intent", () => {
 const result=classify("Any recommendations for a rental apartment in Pune?",["rental apartment"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("lawyer recommendation question is recognized as buyer intent", () => {
 const result=classify("Can anyone recommend a lawyer in Pune?",["lawyer"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("accountant recommendation question is recognized as buyer intent", () => {
 const result=classify("Looking for recommendations for a chartered accountant in Pune.",["chartered accountant"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("tax consultant discovery question is recognized as buyer intent", () => {
 const result=classify("Where can I find a tax consultant in Pune?",["tax consultant"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("pest-control provider question is recognized as buyer intent", () => {
 const result=classify("Any recommendations for pest control in Pune?",["pest control"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("electrician recommendation question is recognized as buyer intent", () => {
 const result=classify("Can anyone suggest an electrician in Pune?",["electrician"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("plumber discovery question is recognized as buyer intent", () => {
 const result=classify("Where to find a plumber in Pune?",["plumber"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("wedding photographer recommendation is recognized as buyer intent", () => {
 const result=classify("Any recommendations for a wedding photographer in Pune?",["wedding photographer"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("event decorator recommendation is recognized as buyer intent", () => {
 const result=classify("Can anyone recommend an event decorator in Pune?",["event decorator"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("packers and movers recommendation is recognized as buyer intent", () => {
 const result=classify("Please suggest reliable packers and movers in Pune.",["packers and movers"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("car mechanic discovery question is recognized as buyer intent", () => {
 const result=classify("Where can I find a car mechanic in Pune?",["car mechanic"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("solar installer recommendation is recognized as buyer intent", () => {
 const result=classify("Anyone know a rooftop solar installer in Pune?",["solar installer"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("beauty salon recommendation is recognized as buyer intent", () => {
 const result=classify("Which beauty salon would you recommend in Pune?",["beauty salon"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("restaurant recommendation remains a buyer question", () => {
 const result=classify("Any recommendations for a family restaurant in Pune?",["family restaurant"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Buyer recommendation question was not qualified: "+JSON.stringify(result));
});

Deno.test("recommendation questions do not override seller promotion rejection", () => {
 const result=classify("Any recommendations? We provide home cleaning services in Pune. Contact us for best price.",["home cleaning"],"Pune, Maharashtra, India",today(),false);
 if(result.score!==0||result.buyerRole!=="seller_or_promotion") throw new Error("Seller promotion passed question intent gate");
});

Deno.test("recommendation questions do not override competitor directory rejection", () => {
 const result=classify("Any recommendations? Top 10 digital marketing agencies in Pune directory.",["digital marketing"],"Pune, Maharashtra, India",today(),false);
 if(result.score!==0||result.buyerRole!=="competitor_or_directory") throw new Error("Competitor directory passed question intent gate");
});

Deno.test("recommendation questions without source date remain unqualified", () => {
 const result=classify("Any recommendations for home cleaning in Pune?",["home cleaning"],"Pune, Maharashtra, India","",false);
 if(result.score!==0||result.fresh) throw new Error("Undated recommendation question passed freshness gate");
});

Deno.test("recommendation questions without locality evidence remain unqualified", () => {
 const result=classify("Any recommendations for home cleaning?",["home cleaning"],"Pune, Maharashtra, India",today(),false);
 if(result.score!==0||result.areaMatch) throw new Error("Question without locality evidence passed area gate");
});


// Regression coverage for recommendation phrasing across additional local service categories.
Deno.test("recommendation wording for accounting firms", () => {
 const result=classify("Looking for recommendations for a chartered accountant in Pune.",["chartered accountant"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("event decorator remains a service category", () => {
 const result=classify("Can anyone recommend an event decorator in Pune?",["event decorator"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("event planner remains a service category", () => {
 const result=classify("Any recommendations for an event planner in Pune?",["event planner"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("event photographer remains a service category", () => {
 const result=classify("Would you recommend an event photographer in Pune?",["event photographer"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("moving service recommendation wording", () => {
 const result=classify("Please suggest reliable packers and movers in Pune.",["packers and movers"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("beauty salon would-you-recommend wording", () => {
 const result=classify("Which beauty salon would you recommend in Pune?",["beauty salon"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("home tutor recommendation wording", () => {
 const result=classify("Would you recommend a home tutor in Pune?",["home tutor"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("interior designer recommendation wording", () => {
 const result=classify("Can anyone recommend an interior designer in Pune?",["interior designer"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("AC repair recommendation wording", () => {
 const result=classify("Please suggest a reliable AC repair service in Pune.",["AC repair"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("car rental recommendation wording", () => {
 const result=classify("Any recommendations for a car rental in Pune?",["car rental"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("caterer recommendation wording", () => {
 const result=classify("Would you recommend a caterer in Pune?",["caterer"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("photographer recommendation wording", () => {
 const result=classify("Please suggest a good photographer in Pune.",["photographer"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("architect recommendation wording", () => {
 const result=classify("Looking for recommendations for an architect in Pune.",["architect"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("physiotherapist recommendation wording", () => {
 const result=classify("Can anyone recommend a physiotherapist in Pune?",["physiotherapist"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("diagnostic centre recommendation wording", () => {
 const result=classify("Any recommendations for a diagnostic centre in Pune?",["diagnostic centre"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("water purifier service recommendation wording", () => {
 const result=classify("Please suggest a reliable water purifier service in Pune.",["water purifier service"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("painter recommendation wording", () => {
 const result=classify("Would you recommend a house painter in Pune?",["house painter"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("security agency recommendation wording", () => {
 const result=classify("Can anyone recommend a security agency in Pune?",["security agency"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("web designer recommendation wording", () => {
 const result=classify("Any recommendations for a web designer in Pune?",["web designer"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

Deno.test("event decorator question is not mistaken for news", () => {
 const result=classify("Can anyone recommend an event decorator in Pune?",["event decorator"],"Pune, Maharashtra, India",today(),false);
 if(result.buyerRole!=="customer_or_buyer"||result.intent!=="question"||!result.questionIntent||result.score<60)
  throw new Error("Recommendation signal not qualified: "+JSON.stringify(result));
});

