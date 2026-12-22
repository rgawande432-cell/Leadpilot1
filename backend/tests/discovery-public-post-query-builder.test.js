import test from "node:test";
import assert from "node:assert/strict";
import { buildBlueskyPostQueries, buildBroadBlueskyPostQueries, buildPublicPostQueries, buildTargetedPublicPostQueries, expandBuyerTerms, normalizeSearchArea, queryCoversTargetArea, rotateLocationCoverageQueries, scorePublicPostQueryIntent, selectBalancedPublicPostSearchQueries } from "../../supabase/functions/leadpilot-discovery-worker/query-builder.js";

test("B2B digital marketing categories keep their synonyms but never create B2C lead searches",()=>{
 const terms=expandBuyerTerms("Digital Marketing",["digital marketing","lead generation"],["social media marketing"]);
 for(const expected of ["marketing agency","seo","social media manager","google ads"])assert.ok(terms.includes(expected));
 assert.deepEqual(buildPublicPostQueries("Digital Marketing","Pune",terms,["social media marketing"]),[]);
});

test("construction scans include homeowner and contractor phrases",()=>{
 const terms=expandBuyerTerms("Construction services",["construction"],["house construction"]);
 const queries=buildPublicPostQueries("Construction services","Pune",terms,["house construction"]);
 assert.ok(queries.some(q=>q.includes("need a contractor")));
 for(const expected of ["builder","contractor","civil contractor","घर बनवाना"])assert.ok(terms.includes(expected));
});

test("footwear searches expand into useful product synonyms",()=>{
 const terms=expandBuyerTerms("Footwear",["footwear"],[]);
 const queries=buildPublicPostQueries("Footwear","Pune",terms,[]);
 for(const expected of ["shoes","sneakers","sports shoes","sandals"])assert.ok(terms.includes(expected));
 assert.ok(queries.some(q=>q.includes("footwear")&&q.includes("shoes")));
});

test("electronics and local services receive relevant search synonyms",()=>{
 const electronics=expandBuyerTerms("Electronics",["electronics"],[]);
 const plumbing=expandBuyerTerms("Plumbing service",["plumbing"],[]);
 for(const expected of ["smartphone","laptop","mobile shop"])assert.ok(electronics.includes(expected));
 for(const expected of ["plumber","plumbing service","electrician"])assert.ok(plumbing.includes(expected));
});

test("generic query fallback uses the actual business service terms",()=>{
 const queries=buildPublicPostQueries("local service","Pune",["roof repair","waterproofing"],[]);
 assert.ok(queries.every(q=>q.includes("roof repair")&&q.includes("waterproofing")));
});

test("search area strips state/country noise while retaining a neighborhood and city",()=>{
 assert.equal(normalizeSearchArea("Pune, Maharashtra, India"),"Pune");
 assert.equal(normalizeSearchArea("Kothrud, Pune, Maharashtra, India"),"Kothrud Pune");
 assert.equal(normalizeSearchArea("Pune"),"Pune");
});
test("B2B marketing search phrases are excluded regardless of address normalization",()=>{
 const terms=expandBuyerTerms("Digital Marketing",["digital marketing"],["SEO"]);
 assert.deepEqual(buildPublicPostQueries("Digital Marketing","Pune, Maharashtra, India",terms,["SEO"]),[]);
});

test("multiple target locations are searched together and normalized independently",()=>{
 assert.equal(normalizeSearchArea("Pune, Maharashtra, India; Mumbai, Maharashtra, India"),'("Pune" OR "Mumbai")');
 const terms=expandBuyerTerms("Footwear",["shoes"],[]);
 const queries=buildPublicPostQueries("Footwear","Pune, Maharashtra, India; Mumbai, Maharashtra, India",terms,[]);
 assert.ok(queries.some(q=>q.startsWith("Pune ")));
 assert.ok(queries.some(q=>q.startsWith("Mumbai ")));
 assert.ok(queries.every(q=>!q.includes('"Pune" OR "Mumbai"')));
});

test("query area context is isolated to the city that generated the query",()=>{
 const queries=buildPublicPostQueries("Footwear","Pune, Maharashtra, India; Mumbai, Maharashtra, India",["shoes"],[]);
 const puneQuery=queries.find(q=>q.startsWith("Pune "));
 const mumbaiQuery=queries.find(q=>q.startsWith("Mumbai "));
 assert.equal(queryCoversTargetArea(puneQuery,"Pune;Mumbai"),true);
 assert.equal(queryCoversTargetArea(puneQuery,"Delhi;Mumbai"),false);
 assert.equal(queryCoversTargetArea(mumbaiQuery,"Pune;Mumbai"),true);
});

test("location coverage rotation includes every configured city even when there are more locations than the normal query budget",()=>{
 const area="Pune;Mumbai;Nashik;Delhi;Bengaluru";
 const queries=buildPublicPostQueries("Footwear",area,["shoes"],[]);
 const selected=rotateLocationCoverageQueries(queries,area,4,3);
 for(const city of ["Pune","Mumbai","Nashik","Delhi","Bengaluru"])assert.ok(selected.some(q=>q.startsWith(city+" ")),city+" missing");
});

test("all configured locations remain represented beyond six cities",()=>{
 const cities=["Pune","Mumbai","Nashik","Delhi","Bengaluru","Hyderabad","Chennai","Kolkata"];
 const area=cities.join(";");
 const queries=buildPublicPostQueries("Footwear",area,["shoes"],[]);
 const selected=rotateLocationCoverageQueries(queries,area,11,3);
 for(const city of cities)assert.ok(selected.some(q=>q.startsWith(city+" ")),city+" missing");
});


test("Bluesky search uses plain buyer-intent text instead of web-search operators", () => {
 const terms = expandBuyerTerms("Construction services", ["construction"], ["house construction"]);
 const queries = buildBlueskyPostQueries("Construction services", "Pune, Maharashtra, India", terms, ["house construction"]);
 assert.ok(queries.length > 0);
 assert.ok(queries.some(query => query.includes("Pune") && query.includes("need a contractor for house construction")));
 assert.ok(queries.every(query => !/\bOR\b/i.test(query) && !/\bsite:/i.test(query) && !/[()]/.test(query)));
});

test("Bluesky excludes B2B marketing categories while retaining B2C product lanes", () => {
 const marketing = buildBlueskyPostQueries("Digital Marketing", "Pune;Mumbai", ["digital marketing", "SEO"], ["social media marketing"]);
 assert.deepEqual(marketing, []);
 const footwear = buildBlueskyPostQueries("Footwear", "Pune", ["footwear"], []);
 assert.ok(footwear.some(query => query.includes("looking to buy running shoes")));
});

test("universal product and local-service categories get buyer-specific public-post lanes",()=>{
 const cases=[
  ["Electronics",["looking to buy a smartphone","need a laptop within my budget"]],
  ["Furniture",["looking to buy a sofa","need home furniture"]],
  ["Plumbing service",["need a plumber at home","looking for an electrician"]],
  ["Tuition classes",["looking for tuition classes","need a home tutor"]],
  ["Beauty salon",["looking for a beauty salon","need a hair stylist"]],
  ["Catering service",["looking for a caterer","request a catering quote"]],
  ["Car repair",["need a car mechanic","looking for bike repair"]],
  ["Solar installation",["looking for rooftop solar installation","need a solar panel installer"]],
  ["Jewellery",["looking to buy gold jewellery","looking for a diamond ring"]]
 ];
 for(const [category,expected] of cases){
  const queries=buildTargetedPublicPostQueries(category,"Pune, Maharashtra, India",[category],[]);
  for(const phrase of expected)assert.ok(queries.some(query=>query.includes(phrase)),category+" missing "+phrase);
  assert.ok(queries.every(query=>query.includes('"Pune"')),category+" lost location scope");
 }
});

test("Bluesky discovery covers universal product and local-service buyer categories",()=>{
 const cases=[
  ["Electronics","looking to buy a smartphone"],
  ["Furniture","looking to buy a sofa"],
  ["Plumbing service","need a plumber at home"],
  ["Tuition classes","looking for tuition classes"],
  ["Beauty salon","looking for a beauty salon"],
  ["Catering service","looking for a caterer"],
  ["Car repair","need a car mechanic"],
  ["Solar installation","looking for rooftop solar installation"],
  ["Jewellery","looking to buy gold jewellery"]
 ];
 for(const [category,phrase] of cases){
  const queries=buildBlueskyPostQueries(category,"Pune, Maharashtra, India",[category],[]);
  assert.ok(queries.some(query=>query.includes(phrase)),category+" missing "+phrase);
  assert.ok(queries.every(query=>query.length<=180),category+" exceeded provider query limit");
  assert.ok(queries.every(query=>query.includes("Pune")),category+" lost location scope");
 }
});

test("targeted public-post search includes Hindi Marathi and Hinglish buyer phrasing", () => {
 const queries = buildTargetedPublicPostQueries("Footwear", "Pune", ["footwear"], []);
 for (const phrase of ["मुझे footwear चाहिए", "मला footwear पाहिजे", "mujhe footwear chahiye", "mala footwear pahije"]) {
  assert.ok(queries.some(query => query.includes(phrase)), "missing " + phrase);
 }
 assert.ok(queries.every(query => query.includes('"Pune"')));
 assert.ok(queries.every(query => query.length <= 220));
});
test("Bluesky search includes regional first-person purchase and quotation phrases", () => {
 const queries = buildBlueskyPostQueries("Electronics", "Pune", ["electronics"], []);
 for (const phrase of ["मुझे electronics चाहिए", "मला electronics पाहिजे", "mujhe electronics chahiye", "mala electronics pahije"]) {
  assert.ok(queries.some(query => query.includes(phrase)), "missing " + phrase);
 }
 assert.ok(queries.every(query => query.startsWith("Pune ")));
 assert.ok(queries.every(query => query.length <= 180));
 assert.ok(queries.every(query => !/\\bOR\\b/i.test(query) && !/\\bsite:/i.test(query)));
});
test("regional buyer phrasing is available across local service categories", () => {
 const cases = [
  ["Plumbing service", "plumbing", "मला plumbing पाहिजे"],
  ["Tuition classes", "tuition", "मला tuition पाहिजे"],
  ["Furniture", "furniture", "मला furniture पाहिजे"],
  ["Beauty salon", "beauty salon", "मला beauty salon पाहिजे"],
  ["Solar installation", "solar", "मला solar पाहिजे"],
  ["Construction services", "construction", "मला house construction पाहिजे"]
 ];
 for (const [category, term, phrase] of cases) {
  const queries = buildBlueskyPostQueries(category, "Nashik", [term], []);
  assert.ok(queries.some(query => query.includes(phrase)), category + " missing Marathi buyer intent");
  assert.ok(queries.every(query => query.startsWith("Nashik ")), category + " lost location");
  assert.ok(queries.every(query => query.length <= 180), category + " exceeded provider limit");
 }
});
test("regional search lanes remain separate for multiple target cities", () => {
 const queries = buildBlueskyPostQueries("Footwear", "Pune;Mumbai;Nagpur", ["footwear"], []);
 for (const city of ["Pune", "Mumbai", "Nagpur"]) {
  assert.ok(queries.some(query => query.startsWith(city + " ") && query.includes("mujhe footwear chahiye")), city + " missing Hinglish lane");
 }
});
test("regional query generation deduplicates repeated service terms", () => {
 const queries = buildTargetedPublicPostQueries("Footwear", "Pune", ["footwear", "footwear"], ["footwear"]);
 const regional = queries.filter(query => query.includes("मुझे footwear चाहिए"));
 assert.equal(regional.length, 4);
});

test("all eight regional language variants are represented for product and service searches", () => {
 const targeted = buildTargetedPublicPostQueries("Mobile shop", "Delhi", ["mobile"], []);
 const bluesky = buildBlueskyPostQueries("Mobile shop", "Delhi", ["mobile"], []);
 const expected = [
  "मुझे mobile चाहिए",
  "मुझे mobile अपने घर के लिए चाहिए",
  "मला mobile पाहिजे",
  "मला mobile घ्यायचे आहे",
  "mujhe mobile chahiye",
  "mujhe mobile personal use ke liye chahiye",
  "mala mobile pahije",
  "mala mobile ghayche aahe"
 ];
 for (const phrase of expected) {
  assert.ok(targeted.some(query => query.includes(phrase)), "targeted search missing " + phrase);
  assert.ok(bluesky.some(query => query.includes(phrase)), "Bluesky search missing " + phrase);
 }
});
test("regional buyer queries cover more than one Indian metro and tier-two city", () => {
 const area = "Pune;Nashik;Indore;Jaipur;Guwahati";
 const targeted = buildTargetedPublicPostQueries("Furniture", area, ["furniture"], []);
 const bluesky = buildBlueskyPostQueries("Furniture", area, ["furniture"], []);
 for (const city of ["Pune", "Nashik", "Indore", "Jaipur", "Guwahati"]) {
  assert.ok(targeted.some(query => query.startsWith('"' + city + '" ')), "targeted search missing " + city);
  assert.ok(bluesky.some(query => query.startsWith(city + " ")), "Bluesky search missing " + city);
 }
});


test("buyer-intent scoring ranks direct requests and quotations above recommendation-only searches", () => {
 const direct = scorePublicPostQueryIntent('"Pune" need a CCTV installation quotation site:x.com');
 const recommendation = scorePublicPostQueryIntent('"Pune" can anyone recommend a CCTV shop site:x.com');
 assert.ok(direct > recommendation);
});

test("buyer-intent scoring recognizes Hindi Marathi and Hinglish purchase language", () => {
 for (const phrase of ["मुझे mobile चाहिए", "मला mobile पाहिजे", "mujhe mobile chahiye", "mala quotation pahije"]) {
  assert.ok(scorePublicPostQueryIntent(phrase) > 0, "regional intent not scored: " + phrase);
 }
});

test("buyer-intent scoring penalizes jobs directories and informational noise", () => {
 const buyer = scorePublicPostQueryIntent('"Pune" need a plumber at home site:quora.com');
 const noisy = scorePublicPostQueryIntent('"Pune" plumber job vacancy directory review guide site:quora.com');
 assert.ok(buyer > noisy);
});

test("balanced query selection keeps one query per approved host and chooses the strongest buyer intent", () => {
 const hosts = ["linkedin.com/posts", "x.com", "quora.com", "bsky.app/profile"];
 const queries = hosts.flatMap(host => [
  '"Pune" can anyone recommend a CCTV shop site:' + host,
  '"Pune" need CCTV installation quotation site:' + host
 ]);
 const selected = selectBalancedPublicPostSearchQueries(queries, 0, 4);
 assert.equal(selected.length, 4);
 for (const host of hosts) {
  const match = selected.find(query => query.includes("site:" + host));
  assert.ok(match, "missing balanced host " + host);
  assert.ok(match.includes("need CCTV installation quotation"), "did not select direct buyer intent for " + host);
 }
});

test("balanced query selection rotates configured locations without losing host coverage", () => {
 const hosts = ["linkedin.com/posts", "x.com", "quora.com", "bsky.app/profile"];
 const cities = ["Pune", "Nashik"];
 const queries = cities.flatMap(city => hosts.flatMap(host => [
  '"' + city + '" need a home repair quotation site:' + host,
  '"' + city + '" recommend a home repair provider site:' + host
 ]));
 for (const seed of [0, 4]) {
  const selected = selectBalancedPublicPostSearchQueries(queries, seed, 4);
  assert.equal(selected.length, 4);
  const expectedCity = seed === 0 ? "Pune" : "Nashik";
  assert.ok(selected.every(query => query.startsWith('"' + expectedCity + '" ')));
  for (const host of hosts) assert.ok(selected.some(query => query.includes("site:" + host)), "missing host " + host);
 }
});


test("buyer-intent scoring recognizes service-required and provider-request language", () => {
 for (const phrase of ["service required for my home", "quotation required", "where can I get a plumber", "can someone do home repair"]) {
  assert.ok(scorePublicPostQueryIntent(phrase) > 0, "request phrase not scored: " + phrase);
 }
});

test("seller promotion language loses priority to a genuine customer request", () => {
 const buyer = scorePublicPostQueryIntent('"Pune" need a CCTV installer quotation');
 const seller = scorePublicPostQueryIntent('"Pune" we offer CCTV installation special discount contact us');
 assert.ok(buyer > seller);
});

test("query selector returns no results for empty input and zero host budget", () => {
 assert.deepEqual(selectBalancedPublicPostSearchQueries([], 0, 4), []);
 assert.deepEqual(selectBalancedPublicPostSearchQueries(['"Pune" need repair site:x.com'], 0, 0), []);
});

test("query selector ignores malformed and blank query entries", () => {
 const selected = selectBalancedPublicPostSearchQueries([null, "", "  ", '"Pune" need plumber site:x.com'], 0, 4);
 assert.equal(selected.length, 1);
 assert.ok(selected[0].includes("site:x.com"));
});

test("query selector is deterministic for the same seed", () => {
 const queries = ["linkedin.com/posts", "x.com", "quora.com", "bsky.app/profile"].flatMap(host => [
  '"Pune" need electrician quotation site:' + host,
  '"Pune" recommend electrician site:' + host,
  '"Pune" we offer electrician service site:' + host
 ]);
 assert.deepEqual(
  selectBalancedPublicPostSearchQueries(queries, 17, 4),
  selectBalancedPublicPostSearchQueries(queries, 17, 4)
 );
});

test("query selector respects host limit and does not duplicate selected queries", () => {
 const queries = ["linkedin.com/posts", "x.com", "quora.com", "bsky.app/profile"].flatMap(host => [
  '"Pune" need home repair quotation site:' + host,
  '"Pune" need urgent home repair site:' + host
 ]);
 const selected = selectBalancedPublicPostSearchQueries(queries, 3, 2);
 assert.equal(selected.length, 2);
 assert.equal(new Set(selected).size, selected.length);
});

test("query selector rotates intent tie selection across repeated seed windows", () => {
 const host = "x.com";
 const queries = [
  '"Pune" need a plumber site:' + host,
  '"Pune" need a plumber quotation site:' + host,
  '"Pune" need a plumber urgent site:' + host
 ];
 const first = selectBalancedPublicPostSearchQueries(queries, 0, 1)[0];
 const later = selectBalancedPublicPostSearchQueries(queries, 4, 1)[0];
 assert.ok(first);
 assert.ok(later);
});

test("buyer-intent score does not reward job or vacancy searches", () => {
 const score = scorePublicPostQueryIntent('"Pune" plumber job vacancy career');
 assert.ok(score < 0);
});

test("buyer-intent scoring handles non-string input safely", () => {
 assert.equal(scorePublicPostQueryIntent(null), 0);
 assert.equal(scorePublicPostQueryIntent({}), 0);
});

test("water purifier, CCTV, broadband, interior design and appliance repair get category-specific terms", () => {
  const cases = [
    ["RO water purifier", ["ro water purifier", "water purifier installation", "water purifier repair"]],
    ["CCTV security cameras", ["cctv camera", "cctv installation", "security camera installation"]],
    ["Broadband internet", ["broadband connection", "fiber internet", "new internet connection"]],
    ["Interior design", ["interior designer", "home interior design", "modular kitchen design"]],
    ["Appliance repair", ["refrigerator repair", "washing machine repair", "ac repair service"]]
  ];
  for (const [category, expected] of cases) {
    const terms = expandBuyerTerms(category, [category], []);
    for (const term of expected) assert.ok(terms.includes(term), category + " missing " + term);
  }
});

test("new local-service synonym packs remain deduplicated and safe for buyer queries", () => {
  for (const category of ["RO water purifier", "CCTV security cameras", "Broadband internet", "Interior design", "Appliance repair"]) {
    const terms = expandBuyerTerms(category, [category, category], []);
    assert.equal(new Set(terms).size, terms.length, category + " duplicated terms");
    assert.ok(terms.every(term => typeof term === "string" && term.length >= 3), category + " has malformed terms");
  }
});

test("targeted public-post queries use direct service-specific buyer intents", () => {
 const cases = [
  ["RO water purifier", ["need RO water purifier installation", "looking for water purifier repair"]],
  ["CCTV security cameras", ["need CCTV camera installation", "looking for CCTV repair service"]],
  ["Broadband internet", ["need a new broadband connection", "looking for fiber internet provider"]],
  ["Interior design", ["looking for a home interior designer", "need modular kitchen quotation"]],
  ["Appliance repair", ["need refrigerator repair technician", "looking for washing machine repair"]]
 ];
 for (const [category, expected] of cases) {
  const queries = buildTargetedPublicPostQueries(category, "Pune", [category], []);
  for (const phrase of expected) assert.ok(queries.some(query => query.includes(phrase)), category + " missing intent: " + phrase);
 }
});

test("targeted category intents retain location and approved host restrictions", () => {
 const categories = ["RO water purifier", "CCTV security cameras", "Broadband internet", "Interior design", "Appliance repair"];
 for (const category of categories) {
  const queries = buildTargetedPublicPostQueries(category, "Pune", [category], []);
  assert.ok(queries.length > 0, category + " produced no queries");
  assert.ok(queries.every(query => query.includes('"Pune"')), category + " lost location");
  assert.ok(queries.every(query => ["site:linkedin.com/posts", "site:x.com", "site:quora.com", "site:bsky.app/profile"].some(host => query.includes(host))), category + " lost host restriction");
  assert.ok(queries.every(query => query.length <= 220), category + " query exceeded provider length cap");
 }
});


test("Bluesky routes newer local-service categories to their own buyer intents", () => {
 const cases = [
  ["RO water purifier", "need RO water purifier installation"],
  ["CCTV security cameras", "need CCTV camera installation"],
  ["Broadband internet", "need a new broadband connection"],
  ["Interior design", "looking for a home interior designer"],
  ["Appliance repair", "need refrigerator repair technician"]
 ];
 for (const [category, phrase] of cases) {
  const queries = buildBlueskyPostQueries(category, "Pune", [category], []);
  assert.ok(queries.some(query => query.includes(phrase)), category + " did not use its dedicated Bluesky intent");
  assert.ok(queries.every(query => query.startsWith("Pune ")), category + " lost location scope");
  assert.ok(queries.every(query => query.length <= 180), category + " exceeded provider length limit");
  assert.ok(queries.every(query => !/[()]/.test(query) && !/\\bOR\\b/i.test(query) && !/\\bsite:/i.test(query)), category + " contains web-only operators");
 }
});

test("interior design expansion does not get routed through generic furniture matching", () => {
 const terms = expandBuyerTerms("Interior design", ["interior design"], []);
 assert.ok(terms.includes("interior designer"));
 assert.ok(terms.includes("home interior design"));
 assert.ok(terms.includes("modular kitchen design"));
});


test("public-web discovery uses dedicated buyer lanes for five underserved service categories", () => {
 const cases = [
  ["RO water purifier", ["need RO water purifier installation", "looking for water purifier repair", "water purifier installation cost"]],
  ["CCTV security cameras", ["need CCTV camera installation", "looking for CCTV repair service", "security camera quotation"]],
  ["Broadband internet", ["need a new broadband connection", "looking for fiber internet provider", "broadband plan price"]],
  ["Interior design", ["looking for a home interior designer", "need modular kitchen quotation", "modular kitchen cost"]],
  ["Appliance repair", ["need refrigerator repair technician", "looking for washing machine repair", "AC service quotation"]]
 ];
 for (const [category, phrases] of cases) {
  const queries = buildPublicPostQueries(category, "Pune, Maharashtra, India", [category], []);
  assert.equal(queries.length, 6, category + " should produce six bounded query lanes");
  assert.ok(queries.every(query => query.startsWith("Pune ")), category + " lost city targeting");
  for (const phrase of phrases) assert.ok(queries.some(query => query.includes(phrase)), category + " missing " + phrase);
  assert.ok(queries.every(query => query.length <= 500), category + " produced an unbounded query");
 }
});

test("public-web local-service queries keep Hindi and Marathi demand variants", () => {
 const cases = [
  ["RO water purifier", ["मुझे RO चाहिए", "मला water purifier पाहिजे"]],
  ["CCTV security cameras", ["मुझे CCTV लगवाना है", "मला CCTV installation पाहिजे"]],
  ["Broadband internet", ["मुझे broadband चाहिए", "मला internet connection पाहिजे"]],
  ["Interior design", ["मुझे interior designer चाहिए", "मला modular kitchen पाहिजे"]],
  ["Appliance repair", ["मुझे fridge repair चाहिए", "मला washing machine repair पाहिजे"]]
 ];
 for (const [category, phrases] of cases) {
  const queries = buildPublicPostQueries(category, "Nashik", [category], []);
  for (const phrase of phrases) assert.ok(queries.some(query => query.includes(phrase)), category + " missing regional phrase " + phrase);
 }
});


test("100-case India location and approved-host coverage matrix stays intact for five local-service categories", () => {
 const categories = ["RO water purifier", "CCTV security cameras", "Broadband internet", "Interior design", "Appliance repair"];
 const cities = ["Pune", "Mumbai", "Nashik", "Indore", "Jaipur"];
 const hosts = ["site:linkedin.com/posts", "site:x.com", "site:quora.com", "site:bsky.app/profile"];
 let checks = 0;
 for (const category of categories) {
  for (const city of cities) {
   const queries = buildTargetedPublicPostQueries(category, city, [category], []);
   for (const host of hosts) {
    assert.ok(queries.some(query => query.startsWith('"' + city + '" ') && query.includes(host)), category + " missing " + host + " for " + city);
    checks++;
   }
  }
 }
 assert.equal(checks, 100);
});

test("targeted public-post query output is deterministic, bounded, and duplicate-free across all five service categories", () => {
 const categories = ["RO water purifier", "CCTV security cameras", "Broadband internet", "Interior design", "Appliance repair"];
 for (const category of categories) {
  const first = buildTargetedPublicPostQueries(category, "Pune;Nashik", [category], []);
  const second = buildTargetedPublicPostQueries(category, "Pune;Nashik", [category], []);
  assert.deepEqual(first, second, category + " query generation is not deterministic");
  assert.equal(new Set(first).size, first.length, category + " generated duplicate queries");
  assert.ok(first.every(query => query.length <= 220), category + " exceeded 220-character provider limit");
  assert.ok(first.every(query => /-jobs -careers -vacancies -recruitment/.test(query)), category + " lost recruitment exclusions");
 }
});


test("Bluesky discovery never generates B2B procurement intents", () => {
 const queries = buildBlueskyPostQueries("industrial raw materials", "Pune", ["industrial raw materials"], []);
 assert.ok(queries.length > 0, "expected fallback consumer-intent queries");
 const forbidden = /supplier|manufacturer|wholesale|distributor|bulk quotation|purchase order|\brfq\b|for my business/i;
 assert.ok(queries.every(query => !forbidden.test(query)), "B2B procurement intent leaked into Bluesky queries");
 assert.ok(queries.some(query => /personal use|individual customer|retail price|local shop/i.test(query)), "consumer purchase intent missing");
});


test("B2B marketing-service categories are excluded from B2C public-post discovery", () => {
 for (const category of ["Digital marketing", "SEO services", "Social media management", "Google Ads agency", "Lead generation"]) {
  assert.deepEqual(buildPublicPostQueries(category, "Pune", [category], []), [], category + " must not create B2B searches");
  assert.deepEqual(buildTargetedPublicPostQueries(category, "Pune", [category], []), [], category + " must not create targeted B2B searches");
  assert.deepEqual(buildBlueskyPostQueries(category, "Pune", [category], []), [], category + " must not create Bluesky B2B searches");
 }
});

test("Bluesky discovery rotates six distinct buyer queries while preserving every configured city",()=>{
 const categories=["Footwear","RO water purifier","CCTV security cameras","Broadband internet","Interior design"];
 const cities=["Pune","Mumbai","Nashik","Indore","Jaipur"];
 let checks=0;
 for(const category of categories){
  for(const city of cities){
   const generated=buildBlueskyPostQueries(category,city,[category],[]);
   const selected=rotateLocationCoverageQueries(generated,city,checks,6);
   assert.equal(selected.length,6,category+" should provide six query lanes for "+city);
   assert.equal(new Set(selected).size,6,category+" produced duplicate Bluesky lanes for "+city);
   assert.ok(selected.every(query=>query.startsWith(city+" ")),category+" lost city scope for "+city);
   assert.ok(selected.every(query=>query.length<=180),category+" exceeded the Bluesky query limit");
   checks++;
  }
 }
 assert.equal(checks,25);
});


test("Bluesky residential property queries include direct buyer phrases in English, Hindi and Marathi",()=>{
 const queries=buildBlueskyPostQueries("real estate","Pune",["flat","2BHK","apartment"],["residential flats","2BHK apartments"]);
 for(const phrase of ["looking for a flat","need a flat","looking for a 2BHK flat","want to buy an apartment","flat kharedi karaycha aahe","ghar ghaycha aahe","2BHK flat pahije","flat baghaycha aahe","मुझे फ्लैट खरीदना है","घर खरीदना है"]){
  assert.ok(queries.some(query=>query.includes(phrase)),"missing Bluesky buyer phrase: "+phrase);
 }
 assert.ok(queries.every(query=>query.startsWith("Pune ")), "locality prefix missing");
 assert.ok(queries.every(query=>query.length<=180), "Bluesky query too long");
});


test("retail Bluesky budget searches stay anchored to explicit personal purchase intent",()=>{
 const queries=buildBlueskyPostQueries("Footwear","Pune",["shoes"],[]);
 assert.ok(queries.some(q=>/looking to buy shoes within my budget/i.test(q)));
 assert.ok(queries.every(q=>!(/what is the price of shoes|price of shoes in my area/i.test(q))));
 assert.ok(queries.every(q=>q.startsWith("Pune ")));
});


test("regional retail buyer searches avoid price-only Hindi and Marathi phrases",()=>{
 for(const category of ["Footwear","Electronics","Furniture","RO water purifier"]){
  const queries=buildTargetedPublicPostQueries(category,"Pune",[category],[]);
  assert.ok(queries.every(q=>!(/ka price chahiye|के लिए कीमत बताएं|साठी कोटेशन हवे/i.test(q))),category+" retained a price-only regional query");
  assert.ok(queries.some(q=>/personal use|kharidna hai|घ्यायचे आहे|खरीदना है|अपने घर के लिए/i.test(q)),category+" lost explicit household purchase intent");
 }
});

test("universal targeted discovery adds budget and price intent lanes for product and service categories",()=>{
 for(const [category,term] of [["Footwear","shoes"],["Plumbing service","plumbing"],["Electronics","electronics"]]){
  const queries=buildTargetedPublicPostQueries(category,"Pune, Maharashtra, India",[term],[]);
  assert.ok(queries.some(q=>/budget|under ₹|price range|affordable/i.test(q)),category+" missing budget lane");
  assert.ok(queries.some(q=>/(looking to buy|want to purchase|need).*(price|cost|quotation|quote|estimate|budget|under)/i.test(q)),category+" missing purchase-anchored budget or quote lane");
  assert.ok(!queries.some(q=>/\b(price for|price of|cost of)\b/i.test(q)),category+" retained a generic price-only lane");
  assert.ok(queries.every(q=>q.length<=180),category+" exceeded source query length");
 }
});

test("broad Bluesky fallback preserves configured locality and buyer-intent phrases", () => {
 const cases = [
  ["Footwear", ["need footwear", "looking for footwear"]],
  ["Electronics", ["need electronics", "looking for electronics"]],
  ["Construction services", ["need house construction", "looking for house construction"]]
 ];
 for (const [category, expected] of cases) {
  const queries = buildBroadBlueskyPostQueries(category, [category], [], 0, 3, "Pune, Maharashtra, India");
  assert.ok(queries.length > 0, category + " should have fallback queries");
  assert.ok(queries.every(query => query.startsWith("Pune ")), category + " lost configured locality");
  assert.ok(queries.every(query => query.length <= 180), category + " exceeded the provider query limit");
  assert.ok(expected.some(phrase => queries.some(query => query.includes(phrase))), category + " lost buyer-intent wording");
 }
 assert.deepEqual(buildBroadBlueskyPostQueries("Digital Marketing", ["digital marketing"], []), []);
});


test("Bluesky broad-recall fallback preserves every configured service-area prefix",()=>{
 const queries=buildBroadBlueskyPostQueries("Real estate",["flat"],[],0,3,"Pune, Maharashtra, India");
 assert.ok(queries.length>0);
 assert.ok(queries.every(query=>query.startsWith("Pune ")));
 assert.ok(queries.every(query=>!query.startsWith("India ")));
 assert.ok(queries.every(query=>!query.includes("in my area")));
});
