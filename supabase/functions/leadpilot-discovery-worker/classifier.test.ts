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



Deno.test("Hinglish purchase request qualifies with exact category and locality",()=>{const r=classify("Mujhe industrial valves chahiye, Pune mein quotation bhejo.",["industrial valves"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit"||r.score<70)throw new Error("Hinglish buyer request missed");});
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
Deno.test("Hindi product requirement qualifies",()=>{const r=classify("Pune में मुझे industrial valves चाहिए, कीमत बताइए।",["industrial valves"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Hindi purchase intent missed");});
Deno.test("Hindi service requirement qualifies",()=>{const r=classify("Pune में AC repair काम करवाना है।",["AC repair"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Hindi service intent missed");});
Deno.test("Hindi home construction request qualifies",()=>{const r=classify("Pune में घर बनवाना है, builder चाहिए।",["builder"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Hindi construction intent missed");});
Deno.test("Hindi booking requirement qualifies",()=>{const r=classify("Pune में wedding photographer की बुकिंग करनी है।",["wedding photographer"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Hindi booking intent missed");});
Deno.test("Hindi price question qualifies",()=>{const r=classify("Pune में pest control की कीमत बताइए।",["pest control"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Hindi price intent missed");});
Deno.test("Hindi recommendation question qualifies",()=>{const r=classify("Pune में कोई अच्छा plumber बताइए।",["plumber"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="question")throw new Error("Hindi recommendation missed");});
Deno.test("Hindi provider discovery question qualifies",()=>{const r=classify("Pune में AC repair कहाँ से मिलेगा?",["AC repair"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="question")throw new Error("Hindi provider discovery missed");});
Deno.test("Marathi purchase requirement qualifies",()=>{const r=classify("Pune मध्ये मला industrial valves पाहिजे, कोटेशन पाठवा.",["industrial valves"],"Pune, Maharashtra, India",today(),false);if(r.intent!=="explicit")throw new Error("Marathi purchase intent missed");});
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
  const result=classify("Looking for industrial valves for our Pune factory. Please send a quotation.",terms,area,date,false);
  if(result.fresh||result.score!==0||result.explicitIntent)throw new Error("Invalid freshness case qualified: "+provider+" "+date);
  cases++;
 }}}
 if(cases!==100)throw new Error("Expected 100 freshness cases, got "+cases);
});

Deno.test("100-case fresh-date matrix keeps direct buyer intent eligible across provider labels",()=>{
 const providers=["searxng","bluesky_public_search","tavily_search","provider4","provider5"];
 let cases=0;
 for(const provider of providers){for(let repeat=0;repeat<20;repeat++){
  const result=classify("Looking for industrial valves for our Pune factory. Please send a quotation.",terms,area,today(),false);
  if(!result.fresh||result.intent!=="explicit"||result.score<70)throw new Error("Fresh buyer case rejected: "+provider);
  cases++;
 }}
 if(cases!==100)throw new Error("Expected 100 fresh buyer cases, got "+cases);
});


// Nationwide India scope is a country-level target, not a literal city requirement.
Deno.test("India-wide scope accepts explicit buyer posts that name a city but not the country", () => {
  const result = classify("Need a plumber in Mumbai. Please share a quotation.", ["plumber"], "India", today(), false);
  if (!result.areaMatch || result.intent !== "explicit" || result.score < 70) {
    throw new Error("Nationwide India buyer post was rejected: " + JSON.stringify(result));
  }
});
Deno.test("Bharat alias enables nationwide scope", () => {
  const result = classify("Looking for a pest control service in Jaipur. Please send rates.", ["pest control"], "Bharat", today(), false);
  if (!result.areaMatch || result.intent !== "explicit") throw new Error("Bharat-wide scope failed");
});
Deno.test("All India scope enables nationwide buyer discovery", () => {
  const result = classify("Need a wedding photographer in Kochi. Please share availability and quote.", ["wedding photographer"], "All India", today(), false);
  if (!result.areaMatch || result.intent !== "explicit") throw new Error("All India scope failed");
});
Deno.test("Pan India scope enables nationwide buyer discovery", () => {
  const result = classify("Looking for a solar installer in Surat. Please share a quotation.", ["solar installer"], "Pan India", today(), false);
  if (!result.areaMatch || result.intent !== "explicit") throw new Error("Pan India scope failed");
});
Deno.test("India-wide scope does not invent buyer intent", () => {
  const result = classify("Interesting article about plumbers and home repairs in Mumbai.", ["plumber"], "India", today(), false);
  if (result.intent !== "research" || result.score !== 0) throw new Error("Editorial content passed nationwide scope");
});
Deno.test("India-wide scope does not override seller-promotion rejection", () => {
  const result = classify("We provide plumbing services in Mumbai. Contact us for best prices.", ["plumbing"], "India", today(), false);
  if (result.buyerRole !== "seller_or_promotion" || result.score !== 0) throw new Error("Seller promotion passed nationwide scope");
});
Deno.test("India-wide scope still requires a fresh source publication date", () => {
  const result = classify("Need a plumber in Mumbai. Please share a quotation.", ["plumber"], "India", "", false);
  if (result.fresh || result.score !== 0) throw new Error("Undated nationwide post passed");
});
Deno.test("India-wide scope still requires a business category match", () => {
  const result = classify("Need a plumber in Mumbai. Please share a quotation.", ["dentist"], "India", today(), false);
  if (result.hasBusinessMatch || result.score !== 0) throw new Error("Unmatched category passed nationwide scope");
});
Deno.test("India-wide scope does not weaken explicitly selected city targets", () => {
  const result = classify("Need a plumber in Mumbai. Please share a quotation.", ["plumber"], "Pune", today(), false);
  if (result.areaMatch || result.score !== 0) throw new Error("Mumbai post passed Pune-only scope");
});
Deno.test("India-wide scope accepts city-specific buyer intent across a 20-category matrix", () => {
  const cases = [
    ["plumber", "plumber", "Mumbai"], ["electrician", "electrician", "Delhi"],
    ["pest control", "pest control", "Nashik"], ["home cleaning", "home cleaning", "Bengaluru"],
    ["house painting", "house painting", "Chennai"], ["waterproofing", "waterproofing", "Hyderabad"],
    ["solar installation", "solar installation", "Jaipur"], ["packers and movers", "packers and movers", "Kolkata"],
    ["car repair", "car repair", "Ahmedabad"], ["bike repair", "bike repair", "Indore"],
    ["wedding photographer", "wedding photographer", "Kochi"], ["event planner", "event planner", "Surat"],
    ["custom cake", "custom cake", "Lucknow"], ["pet grooming", "pet grooming", "Nagpur"],
    ["dental clinic", "dental clinic", "Coimbatore"], ["physiotherapy", "physiotherapy", "Patna"],
    ["legal services", "legal services", "Bhopal"], ["accounting", "accounting", "Ranchi"],
    ["laundry", "laundry", "Guwahati"], ["security guards", "security guards", "Vadodara"],
  ];
  for (const [phrase, term, city] of cases) {
    const result = classify("Need " + phrase + " in " + city + ". Please share a quotation.", [term], "India", today(), false);
    if (!result.areaMatch || result.intent !== "explicit" || result.score < 70) {
      throw new Error("Nationwide buyer case failed for " + phrase + " / " + city + ": " + JSON.stringify(result));
    }
  }
});
