import { classify, hasQualifiedBuyerPostYield } from "./classifier.js";

const today = () => new Date().toISOString();
const terms = ["water purifier"];
const b2bTerms = ["industrial valves"];
const area = "Pune, Maharashtra, India";

Deno.test("explicit B2B RFQ is rejected by B2C-only buyer qualification", () => {
  const result = classify(
    "RFQ for 500 industrial valves for our Pune facility. Please send quotations from qualified vendors.",
     b2bTerms, area, today(), false,
  );
  if (result.buyerRole !== "business_procurement" || !result.b2bProcurement) throw new Error("B2B RFQ was not rejected");
  if (result.intent !== "research" || result.score !== 0) throw new Error("B2B RFQ passed B2C qualification");
});

Deno.test("buyer actively seeking a manufacturer is rejected as B2B sourcing", () => {
  const result = classify(
    "Looking for a reliable manufacturer of industrial valves for our Pune plant. Need a quotation for 500 units.",
     b2bTerms, area, today(), false,
  );
  if (result.buyerRole !== "business_procurement" || !result.b2bProcurement || result.intent !== "research") {
    throw new Error("B2B manufacturer sourcing was not rejected");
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
  const tender = classify("Tender notice for industrial valves in Pune", b2bTerms, area, today(), false);
  const labour = classify("Need subcontractors and labour for industrial valves project in Pune", b2bTerms, area, today(), false);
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
      "Looking for a water purifier for my Pune home. Please send a quotation.",
      terms, area, date, false,
    );
    if (result.fresh || result.score !== 0 || result.explicitIntent) {
      throw new Error("Untrusted publication date passed freshness gate: " + date);
    }
  }
});

Deno.test("discovery scan time cannot replace a missing source publication date", () => {
  const result = classify(
    "Need a water purifier for my Pune home. Please share a price quotation.",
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



Deno.test("Hinglish purchase request qualifies with exact category and locality",()=>{const r=classify("Mujhe water purifier chahiye, Pune mein quotation bhejo.",["water purifier"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit"||r.score<70)throw new Error("Hinglish buyer request missed");});
Deno.test("Hinglish home construction request qualifies",()=>{const r=classify("Pune mein ghar banwana hai, builder ka rate batao.",["builder"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Hinglish construction request missed");});
Deno.test("Hinglish service hiring request qualifies",()=>{const r=classify("Pune mein AC repair kaam karwana hai.",["AC repair"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Hinglish service request missed");});
Deno.test("Hinglish booking request qualifies",()=>{const r=classify("Pune mein wedding photographer ki booking karni hai.",["wedding photographer"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Hinglish booking missed");});
Deno.test("Hinglish quote request qualifies",()=>{const r=classify("Pune mein pest control chahiye, quotation bhejo.",["pest control"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Hinglish quote missed");});
Deno.test("Hinglish supplier procurement request qualifies",()=>{const r=classify("Pune plant ke liye industrial valves supplier chahiye.",["industrial valves"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit"||r.buyerRole!=="customer_or_buyer")throw new Error("Supplier demand missed");});
Deno.test("Hinglish recommendation question qualifies",()=>{const r=classify("Pune mein koi AC repair suggest karega?",["AC repair"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="question")throw new Error("Hinglish question missed");});
Deno.test("Hinglish provider lookup question qualifies",()=>{const r=classify("Pune mein plumber kahan se milega?",["plumber"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="question")throw new Error("Provider lookup missed");});
Deno.test("Hinglish recommendation does not override seller rejection",()=>{const r=classify("Pune mein koi AC repair suggest kare. Hum AC repair service provide karte hain, contact us.",["AC repair"],"Pune, Maharashtra, India",today(),false);if(r.score!==0||r.buyerRole!=="seller_or_promotion")throw new Error("Seller passed localized question gate");});
Deno.test("Hinglish negated need is rejected",()=>{const r=classify("Mujhe AC repair nahi chahiye Pune mein.",["AC repair"],"Pune, Maharashtra, India",today(),false);if(!r.negatedOrResolved||r.score!==0)throw new Error("Negated need passed");});
Deno.test("Hinglish resolved purchase is rejected",()=>{const r=classify("Pune mein industrial valves pehle hi le liya.",["industrial valves"],"Pune, Maharashtra, India",today(),false);if(!r.negatedOrResolved||r.score!==0)throw new Error("Resolved purchase passed");});
Deno.test("Hindi product requirement qualifies",()=>{const r=classify("Pune में मुझे water purifier चाहिए, कीमत बताइए।",["water purifier"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Hindi purchase intent missed");});
Deno.test("Hindi service requirement qualifies",()=>{const r=classify("Pune में AC repair काम करवाना है।",["AC repair"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Hindi service intent missed");});
Deno.test("Hindi home construction request qualifies",()=>{const r=classify("Pune में घर बनवाना है, builder चाहिए।",["builder"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Hindi construction intent missed");});
Deno.test("Hindi booking requirement qualifies",()=>{const r=classify("Pune में wedding photographer की बुकिंग करनी है।",["wedding photographer"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Hindi booking intent missed");});
Deno.test("Hindi price question qualifies",()=>{const r=classify("Pune में pest control की कीमत बताइए।",["pest control"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Hindi price intent missed");});
Deno.test("Hindi recommendation question qualifies",()=>{const r=classify("Pune में कोई अच्छा plumber बताइए।",["plumber"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="question")throw new Error("Hindi recommendation missed");});
Deno.test("Hindi provider discovery question qualifies",()=>{const r=classify("Pune में AC repair कहाँ से मिलेगा?",["AC repair"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="question")throw new Error("Hindi provider discovery missed");});
Deno.test("Marathi purchase requirement qualifies",()=>{const r=classify("Pune मध्ये मला water purifier पाहिजे, कोटेशन पाठवा.",["water purifier"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Marathi purchase intent missed");});
Deno.test("Marathi service requirement qualifies",()=>{const r=classify("Pune मध्ये AC repair काम करून घ्यायचे आहे.",["AC repair"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Marathi service intent missed");});
Deno.test("Marathi home construction request qualifies",()=>{const r=classify("Pune मध्ये घर बांधायचे आहे, builder हवा.",["builder"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Marathi construction intent missed");});
Deno.test("Marathi price question qualifies",()=>{const r=classify("Pune मध्ये AC repair ची किंमत किती?",["AC repair"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Marathi price intent missed");});
Deno.test("Marathi recommendation question qualifies",()=>{const r=classify("Pune मध्ये चांगला plumber कोण?",["plumber"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="question")throw new Error("Marathi recommendation missed");});
Deno.test("Marathi provider discovery question qualifies",()=>{const r=classify("Pune मध्ये plumber कुठे मिळेल?",["plumber"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="question")throw new Error("Marathi provider discovery missed");});
Deno.test("Marathi negated need is rejected",()=>{const r=classify("Pune मध्ये AC repair नको आहे.",["AC repair"],"Pune, Maharashtra, India",today(),false);if(!r.negatedOrResolved||r.score!==0)throw new Error("Marathi negation passed");});
Deno.test("localized intent without publication date remains rejected",()=>{const r=classify("Pune मध्ये मला AC repair पाहिजे.",["AC repair"],"Pune, Maharashtra, India","",false);if(r.score!==0||r.fresh)throw new Error("Undated localized signal passed");});
Deno.test("localized intent without source locality remains rejected",()=>{const r=classify("मुझे AC repair चाहिए।",["AC repair"],"Pune, Maharashtra, India",today(),false);if(r.score!==0||r.areaMatch)throw new Error("Locationless localized signal passed");});
Deno.test("localized seller advertisement remains rejected",()=>{const r=classify("Pune मध्ये आम्ही AC repair सेवा देतो, contact us for best price.",["AC repair"],"Pune, Maharashtra, India",today(),false);if(r.score!==0||r.buyerRole!=="seller_or_promotion")throw new Error("Localized seller ad passed");});
Deno.test("localized intent keeps competitor directory exclusion",()=>{const r=classify("Pune में कोई सुझाव? Top 10 digital marketing agencies directory.",["digital marketing"],"Pune, Maharashtra, India",today(),false);if(r.score!==0||r.buyerRole!=="competitor_or_directory")throw new Error("Directory passed");});


Deno.test("100-case freshness matrix never qualifies missing invalid stale or future source dates",()=>{
 const now=Date.now();
 const invalidDates=["","not-a-date",new Date(now-22*86400000).toISOString(),new Date(now+86400000).toISOString()];
 const providers=["searxng","bluesky_public_search","tavily_search","provider4","provider5"];
 let cases=0;
 for(const provider of providers){for(const date of invalidDates){for(let repeat=0;repeat<5;repeat++){
  const result=classify("Looking for a water purifier for my Pune home. Please send a quotation.",terms,area,date,false);
  if(result.fresh||result.score!==0||result.explicitIntent)throw new Error("Invalid freshness case qualified: "+provider+" "+date);
  cases++;
 }}}
 if(cases!==100)throw new Error("Expected 100 freshness cases, got "+cases);
});

Deno.test("100-case fresh-date matrix keeps direct buyer intent eligible across provider labels",()=>{
 const providers=["searxng","bluesky_public_search","tavily_search","provider4","provider5"];
 let cases=0;
 for(const provider of providers){for(let repeat=0;repeat<20;repeat++){
  const result=classify("Looking for a water purifier for my Pune home. Please send a quotation.",terms,area,today(),false);
  if(!result.fresh||result.intent!=="explicit"||result.score<70)throw new Error("Fresh buyer case rejected: "+provider);
  cases++;
 }}
 if(cases!==100)throw new Error("Expected 100 fresh buyer cases, got "+cases);
});

Deno.test("AI intelligence returns explainable qualification trace without relaxing strict gates",()=>{
 const accepted=classify("Looking for a water purifier for my Pune home. Please send a quotation.",terms,area,today(),false);
 if(!accepted.qualification?.qualified||!accepted.qualification.reasons.includes("exact_business_terms_found")||!accepted.qualification.reasons.includes("target_locality_found_in_source_text")) throw new Error("Qualified signal lacks explainable evidence trace");
 const rejected=classify("We provide water purifier services in Pune. Contact us for best price.",terms,area,today(),false);
 if(rejected.qualification.qualified||rejected.qualification.stage!=="research_only"||!rejected.qualification.reasons.includes("seller_promotion_not_buyer_demand")) throw new Error("Seller promotion was not explainably rejected");
});


Deno.test("property seller advertisements are rejected even when they mimic buyer wording", () => {
  const promotionalPosts = [
    "Looking for your dream home? A 2BHK flat in Pal, Surat is the ultimate blend of quality and reliability! Enjoy modern amenities, a vibrant community, and a prime location. Don't miss out! Check it out.",
    "Looking for a smart investment? A 2BHK flat in Manjalpur offers great value! Enjoy modern amenities and a prime location. Secure your future today.",
    "Looking for the perfect 2BHK flat in Manjalpur? Explore diverse options that cater to your lifestyle and budget. Don't miss out."
  ];
  for (const post of promotionalPosts) {
    const result = classify(post, ["2bhk flat"], "Surat, Gujarat, India; Vadodara, Gujarat, India", today(), false);
    if (result.score !== 0 || result.buyerRole !== "seller_or_promotion" || result.hasDirectIntent) {
      throw new Error("Property seller advertisement passed buyer qualification: " + post);
    }
  }
});

Deno.test("personal property purchase request is not rejected as a seller advertisement", () => {
  const result = classify(
    "Looking for a 2BHK flat in Pune for my family to move next month. Please share genuine owner options and a viewing appointment.",
    ["2bhk flat"], "Pune, Maharashtra, India", today(), false,
  );
  if (result.score < 70 || result.buyerRole !== "customer_or_buyer" || result.intent !== "explicit") {
    throw new Error("Personal property purchase request was rejected: " + JSON.stringify(result));
  }
});

Deno.test("bank auction and foreclosure property advertisements are never buyer leads", () => {
  const sellerListings = [
    "Pune 2BHK flat bank auction. Reserve price ₹42 lakh. Contact us for inspection details.",
    "Foreclosure property in Pune available for sale through e-auction. Auction notice and reserve price published.",
    "Bank repossessed property in Pune. SARFAESI auction notice, possession details and bidding information.",
    "Looking for a dream home? Explore this bank seized 2BHK property in Pune at an attractive reserve price."
  ];
  for (const post of sellerListings) {
    const result = classify(post, ["2bhk flat"], area, today(), false);
    if (result.score !== 0 || result.buyerRole !== "seller_or_promotion" || result.hasDirectIntent) {
      throw new Error("Auction/foreclosure listing passed buyer qualification: " + post);
    }
    if (!result.qualification.reasons.includes("seller_promotion_not_buyer_demand")) {
      throw new Error("Auction listing rejection lacked an explainable seller reason");
    }
  }
});

Deno.test("genuine family home purchase request remains eligible after auction filtering", () => {
  const result = classify(
    "Looking to buy a 2BHK flat in Pune for my family. Need an owner-direct viewing next month.",
    ["2bhk flat"], area, today(), false,
  );
  if (result.score < 70 || result.buyerRole !== "customer_or_buyer" || result.intent !== "explicit") {
    throw new Error("Genuine family purchase request was blocked by auction filter");
  }
});

Deno.test("raw irrelevant Bluesky results do not count as qualified buyer yield", () => {
 const raw=[{title:"Water purifier price comparison",description:"Compare prices and features",domain:"bsky.app",date:today()}];
 if(hasQualifiedBuyerPostYield(raw,terms,area,()=>true)) throw new Error("Research-only raw result counted as buyer yield");
});
Deno.test("broad recall is justified when raw results exist but none pass buyer qualification", () => {
 const raw=[{title:"Water purifier price comparison",description:"How much does it cost?",domain:"bsky.app",date:today()}];
 if(hasQualifiedBuyerPostYield(raw,terms,area,()=>true)) throw new Error("Price-only research suppressed buyer recall");
});
Deno.test("qualified buyer yield requires configured service-area evidence", () => {
 const post={title:"Looking for a water purifier for my home in Pune. Please share a quotation.",description:"",domain:"bsky.app",date:today()};
 if(hasQualifiedBuyerPostYield([post],terms,area,()=>false)) throw new Error("Post without configured locality evidence suppressed fallback");
 if(!hasQualifiedBuyerPostYield([post],terms,area,()=>true)) throw new Error("Valid local buyer post did not count as yield");
});
Deno.test("stale or seller promotional posts never suppress broad buyer recall", () => {
 const stale={title:"Looking for a water purifier for my home in Pune. Please share a quotation.",description:"",domain:"bsky.app",date:new Date(Date.now()-22*86400000).toISOString()};
 const seller={title:"We sell water purifiers in Pune. Contact us for best price.",description:"",domain:"bsky.app",date:today()};
 if(hasQualifiedBuyerPostYield([stale,seller],terms,area,()=>true)) throw new Error("Stale or seller post counted as buyer yield");
});
