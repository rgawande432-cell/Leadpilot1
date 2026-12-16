import {
  normalizeSearchArea,
  buildBlueskyPostQueries,
  buildPublicPostQueries,
  rotateLocationCoverageQueries,
  queryCoversTargetArea,
  buildDiscoveryQueries,
  expandBuyerTerms,
  buildTargetedPublicPostQueries,
  selectBalancedPublicPostSearchQueries,
} from "./query-builder.js";

Deno.test("normalizes locality and city while removing state and country", () => {
  if (normalizeSearchArea("Baner, Pune, Maharashtra, India") !== "Baner Pune") {
    throw new Error("Locality/city hierarchy was not normalized");
  }
  if (normalizeSearchArea("Pune, Maharashtra, India") !== "Pune") {
    throw new Error("City-only target retained state/country tokens");
  }
});

Deno.test("multi-location search keeps each requested locality in the query set", () => {
  const areas = "Baner, Pune, Maharashtra;Wakad, Pune, Maharashtra;Andheri, Mumbai, Maharashtra";
  const queries = buildPublicPostQueries("AC repair", areas, ["AC repair"], ["air conditioner service"]);
  for (const required of ["Baner Pune", "Wakad Pune", "Andheri Mumbai"]) {
    if (!queries.some((query) => query.startsWith(required))) {
      throw new Error("Missing location coverage for " + required);
    }
  }
});

Deno.test("location rotation allocates at least one query to every configured target", () => {
  const areas = "Baner, Pune, Maharashtra;Wakad, Pune, Maharashtra;Andheri, Mumbai, Maharashtra";
  const queries = buildPublicPostQueries("AC repair", areas, ["AC repair"], []);
  const rotated = rotateLocationCoverageQueries(queries, areas, 1, 2);
  for (const required of ["Baner Pune", "Wakad Pune", "Andheri Mumbai"]) {
    if (!rotated.some((query) => query.startsWith(required))) {
      throw new Error("Rotation omitted configured target " + required);
    }
  }
});

Deno.test("location evidence requires locality and city, but ignores state name", () => {
  if (!queryCoversTargetArea('"Baner" "Pune" AC repair', "Baner, Pune, Maharashtra")) {
    throw new Error("Exact locality/city evidence did not match");
  }
  if (queryCoversTargetArea('"Wakad" "Pune" AC repair', "Baner, Pune, Maharashtra")) {
    throw new Error("Different locality in same city was incorrectly accepted");
  }
  if (queryCoversTargetArea('"Mumbai" AC repair', "Pune, Maharashtra")) {
    throw new Error("Different city was incorrectly accepted");
  }
});

Deno.test("universal discovery lanes retain buyers seeking suppliers and manufacturers", () => {
  const queries = buildDiscoveryQueries("industrial valves", "Pune, Maharashtra", ["industrial valves"]);
  const supplierLane = queries.find((query) => /need a supplier|looking for a manufacturer|seeking a vendor/i.test(query));
  if (!supplierLane) throw new Error("Supplier-seeking buyer lane is missing");
  if (/-supplier|-vendor/.test(supplierLane)) {
    throw new Error("Supplier-seeking buyer lane is incorrectly excluded");
  }
});

Deno.test("category expansion covers common Indian retail and service categories", () => {
  const cases = [
    ["footwear", ["running shoes", "sports shoes"]],
    ["solar installation", ["solar panel", "rooftop solar"]],
    ["electronics", ["smartphone", "laptop"]],
    ["home furniture", ["sofa", "wardrobe"]],
    ["coaching classes", ["home tutor", "training institute"]],
  ];
  for (const [category, expected] of cases) {
    const expanded = expandBuyerTerms(category, [category], []);
    for (const term of expected) {
      if (!expanded.includes(term)) throw new Error(category + " missing " + term);
    }
  }
});

Deno.test("category budget lanes honor owner-configured price ranges", () => {
  const queries = buildDiscoveryQueries("footwear", "Pune", ["running shoes"], {
    priceRanges: ["₹1500-₹3000"],
  });
  if (!queries.some((query) => query.includes("₹1500-₹3000"))) {
    throw new Error("Configured price range was not used in search lanes");
  }
});

Deno.test("default footwear budget lanes include common Indian price thresholds", () => {
  const queries = buildDiscoveryQueries("footwear", "Pune", ["running shoes"]);
  const joined = queries.join(" ");
  for (const amount of ["₹500", "₹1000", "₹2000", "₹5000"]) {
    if (!joined.includes(amount)) throw new Error("Missing budget threshold " + amount);
  }
});

Deno.test("balanced public-post discovery covers every approved platform in one scan", () => {
  const queries = buildTargetedPublicPostQueries("Construction services", "Pune, Maharashtra", ["construction", "builder"], []);
  const selected = selectBalancedPublicPostSearchQueries(queries, 3, 4);
  for (const host of ["linkedin.com/posts", "x.com", "quora.com", "bsky.app/profile"]) {
    if (!selected.some((query) => query.includes("site:" + host))) {
      throw new Error("Balanced discovery omitted approved platform " + host);
    }
  }
  if (selected.length !== 4) throw new Error("Expected one search lane per approved platform");
});

Deno.test("construction category expansion includes Hindi and Marathi buyer vocabulary", () => {
  const expanded = expandBuyerTerms("Construction services", ["Construction"], []);
  for (const term of ["बांधकाम", "घर बांधायचं", "कंत्राटदार", "घर बनवाना"]) {
    if (!expanded.includes(term)) throw new Error("Construction expansion missing " + term);
  }
});

Deno.test("construction searches target direct home-build demand and suppress promotional noise", () => {
  const queries = buildTargetedPublicPostQueries(
    "Construction services", "Pune, Maharashtra", ["construction", "builder"], [],
  );
  const joined = queries.join("\n").toLowerCase();
  for (const phrase of ["looking to build my own house", "ghar banwana hai", "मुझे घर बनवाना है", "मला घर बांधायचे आहे", "बांधकामासाठी कंत्राटदार हवा"]) {
    if (!joined.includes(phrase.toLowerCase())) throw new Error("Missing construction buyer phrase: " + phrase);
  }
  if (!joined.includes("-testimonial") || !joined.includes("-completed") || !joined.includes("-portfolio")) {
    throw new Error("Construction queries must exclude common promotional content");
  }
});


Deno.test("balanced platform selection keeps one location across all platform lanes", () => {
  const areas = "Baner, Pune, Maharashtra;Wakad, Pune, Maharashtra;Andheri, Mumbai, Maharashtra";
  const queries = buildTargetedPublicPostQueries("Construction services", areas, ["builder"], []);
  const selected = selectBalancedPublicPostSearchQueries(queries, 0, 4);
  const prefixes = new Set(selected.map(query => query.match(/^"([^"]+)"/)?.[1]));
  if (prefixes.size !== 1) throw new Error("A scan mixed different location targets");
});

Deno.test("balanced platform selection rotates to the next configured location", () => {
  const areas = "Baner, Pune, Maharashtra;Wakad, Pune, Maharashtra;Andheri, Mumbai, Maharashtra";
  const queries = buildTargetedPublicPostQueries("Construction services", areas, ["builder"], []);
  const first = selectBalancedPublicPostSearchQueries(queries, 0, 4);
  const second = selectBalancedPublicPostSearchQueries(queries, 4, 4);
  if (first[0] === second[0]) throw new Error("Location rotation did not change the selected query");
  if (!second.some(query => query.startsWith('"Wakad Pune" '))) throw new Error("Second scan did not include Wakad Pune");
});

Deno.test("balanced platform selection eventually covers every configured target", () => {
  const areas = "Baner, Pune, Maharashtra;Wakad, Pune, Maharashtra;Andheri, Mumbai, Maharashtra";
  const queries = buildTargetedPublicPostQueries("Construction services", areas, ["builder"], []);
  const observed = new Set();
  for (let seed = 0; seed < 12; seed += 4) {
    for (const query of selectBalancedPublicPostSearchQueries(queries, seed, 4)) observed.add(query.match(/^"([^"]+)"/)?.[1]);
  }
  for (const location of ["Baner Pune", "Wakad Pune", "Andheri Mumbai"]) {
    if (!observed.has(location)) throw new Error("Location rotation never selected " + location);
  }
});

Deno.test("balanced platform selection remains capped at requested host count", () => {
  const queries = buildTargetedPublicPostQueries("AC repair", "Pune", ["AC repair"], []);
  if (selectBalancedPublicPostSearchQueries(queries, 0, 2).length !== 2) throw new Error("Host limit was ignored");
});

Deno.test("balanced platform selection handles empty query list", () => {
  if (selectBalancedPublicPostSearchQueries([], 1, 4).length !== 0) throw new Error("Empty input produced queries");
});

Deno.test("balanced platform selection tolerates non-array input", () => {
  if (selectBalancedPublicPostSearchQueries(null, 1, 4).length !== 0) throw new Error("Invalid input produced queries");
});

Deno.test("balanced platform selection never emits duplicate queries", () => {
  const queries = buildTargetedPublicPostQueries("Construction services", "Pune", ["builder"], []);
  const selected = selectBalancedPublicPostSearchQueries(queries, 7, 4);
  if (new Set(selected).size !== selected.length) throw new Error("Duplicate query selected");
});

Deno.test("balanced platform selection preserves site restrictions", () => {
  const queries = buildTargetedPublicPostQueries("Construction services", "Pune", ["builder"], []);
  const selected = selectBalancedPublicPostSearchQueries(queries, 0, 4);
  if (selected.some(query => !/site:(linkedin\.com\/posts|x\.com|quora\.com|bsky\.app\/profile)/.test(query))) throw new Error("Unrestricted query selected");
});

Deno.test("location rotation is deterministic for the same seed", () => {
  const queries = buildTargetedPublicPostQueries("Construction services", "Pune;Mumbai", ["builder"], []);
  const a = selectBalancedPublicPostSearchQueries(queries, 13, 4);
  const b = selectBalancedPublicPostSearchQueries(queries, 13, 4);
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error("Same seed produced different selection");
});

Deno.test("location rotation changes deterministically with seed", () => {
  const queries = buildTargetedPublicPostQueries("Construction services", "Pune;Mumbai", ["builder"], []);
  const a = selectBalancedPublicPostSearchQueries(queries, 0, 4);
  const b = selectBalancedPublicPostSearchQueries(queries, 4, 4);
  if (JSON.stringify(a) === JSON.stringify(b)) throw new Error("Different location seed produced identical selection");
});

Deno.test("single-location selection does not invent another target", () => {
  const queries = buildTargetedPublicPostQueries("Construction services", "Pune, Maharashtra", ["builder"], []);
  const selected = selectBalancedPublicPostSearchQueries(queries, 15, 4);
  if (selected.some(query => !query.startsWith('"Pune" '))) throw new Error("Unexpected location in selected queries");
});

Deno.test("location selection cycles back after all configured targets", () => {
  const queries = buildTargetedPublicPostQueries("Construction services", "Pune;Mumbai", ["builder"], []);
  const first = selectBalancedPublicPostSearchQueries(queries, 0, 4);
  const cycle = selectBalancedPublicPostSearchQueries(queries, 8, 4);
  if (!cycle.every(query => query.startsWith('"Pune" '))) throw new Error("Location cycle did not wrap to Pune");
});

Deno.test("rotating locations does not remove Hindi construction intent", () => {
  const queries = buildTargetedPublicPostQueries("Construction services", "Pune;Mumbai", ["builder"], []);
  const selected = selectBalancedPublicPostSearchQueries(queries, 8, 4);
  if (!queries.some(query => /घर बनवाना|मकान बनवाना|मला घर बांधायचे/.test(query))) throw new Error("Hindi/Marathi buyer intent missing from query pool");
});

Deno.test("rotating locations does not remove Marathi construction intent", () => {
  const queries = buildTargetedPublicPostQueries("Construction services", "Pune;Mumbai", ["builder"], []);
  const selected = selectBalancedPublicPostSearchQueries(queries, 12, 4);
  if (!queries.some(query => /मला घर बांधायचे|घर बांधायचं/.test(query))) throw new Error("Marathi buyer intent missing from query pool");
});

Deno.test("all four approved social hosts remain represented after location rotation", () => {
  const queries = buildTargetedPublicPostQueries("AC repair", "Pune;Mumbai", ["AC repair"], []);
  const selected = selectBalancedPublicPostSearchQueries(queries, 5, 4);
  for (const host of ["linkedin.com/posts", "x.com", "quora.com", "bsky.app/profile"]) {
    if (!selected.some(query => query.includes("site:" + host))) throw new Error("Host missing after rotation: " + host);
  }
});

Deno.test("location rotation works with a zero host limit safely", () => {
  const queries = buildTargetedPublicPostQueries("AC repair", "Pune", ["AC repair"], []);
  if (selectBalancedPublicPostSearchQueries(queries, 0, 0).length !== 0) throw new Error("Zero host limit not respected");
});

Deno.test("location rotation accepts negative seeds deterministically", () => {
  const queries = buildTargetedPublicPostQueries("AC repair", "Pune;Mumbai", ["AC repair"], []);
  const selected = selectBalancedPublicPostSearchQueries(queries, -4, 4);
  if (selected.length !== 4) throw new Error("Negative seed broke selection");
});

Deno.test("location rotation handles decimal seeds", () => {
  const queries = buildTargetedPublicPostQueries("AC repair", "Pune;Mumbai", ["AC repair"], []);
  if (selectBalancedPublicPostSearchQueries(queries, 3.5, 4).length !== 4) throw new Error("Decimal seed broke selection");
});

Deno.test("non-location query prefixes remain selectable", () => {
  const queries = ["site:x.com need builder", "site:quora.com need builder"];
  const selected = selectBalancedPublicPostSearchQueries(queries, 0, 2);
  if (selected.length !== 2) throw new Error("Queries without location prefix were dropped");
});

Deno.test("location-aware query rotation retains buyer-only exclusions", () => {
  const queries = buildTargetedPublicPostQueries("Construction services", "Pune;Mumbai", ["builder"], []);
  const selected = selectBalancedPublicPostSearchQueries(queries, 4, 4).join(" ").toLowerCase();
  for (const term of ["-jobs", "-testimonial", "-completed", "-portfolio"]) {
    if (!selected.includes(term)) throw new Error("Promotional/job-noise exclusion missing: " + term);
  }
  for (const buyerTerm of ["-hiring", "-tender", "-supplier", "-vendor", "-subcontractor"]) {
    if (selected.includes(buyerTerm)) throw new Error("Potential buyer wording was broadly excluded: " + buyerTerm);
  }
});


Deno.test("targeted buyer queries do not exclude supplier-seeking demand", () => {
 const queries=buildTargetedPublicPostQueries("industrial supplier", "Pune", ["industrial valves"], []);
 const joined=queries.join(" ").toLowerCase();
 for(const phrase of ["need a supplier","looking for a manufacturer","need a wholesale supplier","looking for a distributor","need a vendor for bulk supply"]) {
  if(!joined.includes(phrase)) throw new Error("Missing procurement buyer phrase: "+phrase);
 }
 if(joined.includes("-supplier")||joined.includes("-vendor")) throw new Error("Procurement demand is excluded by a negative term");
});

Deno.test("targeted buyer queries do not exclude contractor-hiring demand", () => {
 const joined=buildTargetedPublicPostQueries("construction services","Pune",["builder"],[]).join(" ").toLowerCase();
 if(!joined.includes("need a contractor")) throw new Error("Contractor demand phrase missing");
 if(joined.includes("-hiring")) throw new Error("Broad hiring exclusion may hide buyer requests");
});

Deno.test("targeted searches retain valid procurement tender wording", () => {
 const joined=buildTargetedPublicPostQueries("industrial equipment","Pune",["industrial equipment"],[]).join(" ").toLowerCase();
 if(joined.includes("-tender")) throw new Error("Procurement tender demand was broadly excluded");
});

Deno.test("targeted queries still suppress job and recruitment noise", () => {
 const joined=buildTargetedPublicPostQueries("home services","Pune",["plumbing"],[]).join(" ").toLowerCase();
 for(const noise of ["-jobs","-careers","-vacancies","-recruitment"]) if(!joined.includes(noise)) throw new Error("Missing noise exclusion "+noise);
});

Deno.test("healthcare query pack covers doctor and clinic demand", () => {
 const joined=buildTargetedPublicPostQueries("healthcare clinic","Pune",["healthcare"],[]).join(" ").toLowerCase();
 for(const phrase of ["looking for a doctor","recommend a nearby clinic","need a dentist appointment"]) if(!joined.includes(phrase)) throw new Error("Missing healthcare intent "+phrase);
});

Deno.test("medical query pack covers diagnostic and physiotherapy demand", () => {
 const joined=buildTargetedPublicPostQueries("medical diagnostic centre","Pune",["diagnostic"],[]).join(" ").toLowerCase();
 for(const phrase of ["looking for diagnostic tests","need a physiotherapist"]) if(!joined.includes(phrase)) throw new Error("Missing medical intent "+phrase);
});

Deno.test("cleaning query pack covers home and deep-clean demand", () => {
 const joined=buildTargetedPublicPostQueries("home cleaning","Pune",["cleaning"],[]).join(" ").toLowerCase();
 for(const phrase of ["need home cleaning service","request a deep cleaning quote"]) if(!joined.includes(phrase)) throw new Error("Missing cleaning intent "+phrase);
});

Deno.test("pest-control query pack covers explicit service requests", () => {
 const joined=buildTargetedPublicPostQueries("pest control","Pune",["pest control"],[]).join(" ").toLowerCase();
 if(!joined.includes("looking for pest control")) throw new Error("Pest-control intent missing");
});

Deno.test("real-estate query pack covers purchase and rental demand", () => {
 const joined=buildTargetedPublicPostQueries("real estate","Pune",["property"],[]).join(" ").toLowerCase();
 for(const phrase of ["looking to buy a flat","need a rental apartment","request a property viewing"]) if(!joined.includes(phrase)) throw new Error("Missing real-estate intent "+phrase);
});

Deno.test("property query pack covers budget-qualified demand", () => {
 const joined=buildTargetedPublicPostQueries("property consultant","Pune",["property"],[]).join(" ").toLowerCase();
 if(!joined.includes("looking for property in my budget")) throw new Error("Budget-qualified property intent missing");
});

Deno.test("legal services query pack covers lawyer demand", () => {
 const joined=buildTargetedPublicPostQueries("legal services","Pune",["lawyer"],[]).join(" ").toLowerCase();
 if(!joined.includes("looking for a lawyer")) throw new Error("Lawyer intent missing");
});

Deno.test("accounting query pack covers CA and tax consultant demand", () => {
 const joined=buildTargetedPublicPostQueries("chartered accountant","Pune",["accountant"],[]).join(" ").toLowerCase();
 for(const phrase of ["need a chartered accountant","looking for a tax consultant"]) if(!joined.includes(phrase)) throw new Error("Missing accounting intent "+phrase);
});

Deno.test("event services query pack covers photography and decoration", () => {
 const joined=buildTargetedPublicPostQueries("event services","Pune",["event"],[]).join(" ").toLowerCase();
 for(const phrase of ["looking for a wedding photographer","need an event decorator"]) if(!joined.includes(phrase)) throw new Error("Missing event intent "+phrase);
});

Deno.test("wedding query pack covers event-planning quote requests", () => {
 const joined=buildTargetedPublicPostQueries("wedding planner","Pune",["wedding"],[]).join(" ").toLowerCase();
 if(!joined.includes("request an event planning quote")) throw new Error("Event quote intent missing");
});

Deno.test("packers and movers query pack covers household relocation", () => {
 const joined=buildTargetedPublicPostQueries("packers and movers","Pune",["packers"],[]).join(" ").toLowerCase();
 for(const phrase of ["need packers and movers","looking for home relocation service"]) if(!joined.includes(phrase)) throw new Error("Missing relocation intent "+phrase);
});

Deno.test("office relocation query pack covers commercial moving demand", () => {
 const joined=buildTargetedPublicPostQueries("office shifting services","Pune",["relocation"],[]).join(" ").toLowerCase();
 if(!joined.includes("need office shifting service")) throw new Error("Office shifting intent missing");
});

Deno.test("professional services query pack covers consultation requests", () => {
 const joined=buildTargetedPublicPostQueries("professional services","Pune",["professional service"],[]).join(" ").toLowerCase();
 if(!joined.includes("request a professional service consultation")) throw new Error("Consultation intent missing");
});

Deno.test("all newly added category packs preserve the requested locality", () => {
 const categories=["healthcare clinic","home cleaning","real estate","legal services","event services","packers and movers"];
 for(const category of categories) {
  const queries=buildTargetedPublicPostQueries(category,"Baner, Pune, Maharashtra",[category],[]);
  if(!queries.length||queries.some(query=>!query.startsWith('"Baner Pune" '))) throw new Error("Location scope drift for "+category);
 }
});

Deno.test("all targeted buyer queries remain within provider query length cap", () => {
 const categories=["healthcare clinic","home cleaning","real estate","legal services","event services","packers and movers","industrial supplier","construction services"];
 for(const category of categories) {
  const queries=buildTargetedPublicPostQueries(category,"Baner, Pune, Maharashtra",[category],[]);
  if(queries.some(query=>query.length>220)) throw new Error("Query exceeds provider limit for "+category);
 }
});

Deno.test("targeted category search remains balanced across all approved public-post hosts", () => {
 const queries=buildTargetedPublicPostQueries("healthcare clinic","Pune",["healthcare"],[]);
 const selected=selectBalancedPublicPostSearchQueries(queries,5,4);
 for(const host of ["linkedin.com/posts","x.com","quora.com","bsky.app/profile"]) if(!selected.some(query=>query.includes("site:"+host))) throw new Error("Missing host "+host);
});

Deno.test("X and Bluesky search lanes require post identifiers instead of profile pages", () => {
 const queries=buildTargetedPublicPostQueries("Construction services","Pune",[ "builder" ],[]);
 const x=queries.filter(query=>query.includes("site:x.com"));
 const bluesky=queries.filter(query=>query.includes("site:bsky.app/profile"));
 if(!x.length||x.some(query=>!query.includes("inurl:status"))) throw new Error("X search must target status URLs");
 if(!bluesky.length||bluesky.some(query=>!query.includes("inurl:post"))) throw new Error("Bluesky web search must target post URLs");
});
Deno.test("balanced source selection preserves X and Bluesky post-path constraints", () => {
 const queries=buildTargetedPublicPostQueries("AC repair","Pune",["AC repair"],[]);
 const selected=selectBalancedPublicPostSearchQueries(queries,2,4);
 if(!selected.some(query=>query.includes("site:x.com")&&query.includes("inurl:status"))) throw new Error("X status lane missing");
 if(!selected.some(query=>query.includes("site:bsky.app/profile")&&query.includes("inurl:post"))) throw new Error("Bluesky post lane missing");
});


Deno.test("balanced selector never falls back to a different locality for a missing host lane", () => {
 const queries=[
  '"Baner Pune" need builder site:linkedin.com/posts',
  '"Wakad Pune" need builder site:x.com inurl:status',
  '"Baner Pune" need builder site:quora.com',
  '"Baner Pune" need builder site:bsky.app/profile inurl:post',
 ];
 const selected=selectBalancedPublicPostSearchQueries(queries,0,4);
 if(selected.some(query=>!query.startsWith('"Baner Pune" '))) throw new Error("Selector mixed localities to fill a missing host");
 if(selected.length!==3) throw new Error("Selector should skip the host with no query for the selected locality");
});

Deno.test("balanced selector keeps locality stable across 20 buyer categories", () => {
 const categories=["AC repair","water purifier","CCTV installation","broadband","interior design","appliance repair","footwear","solar installation","electronics","furniture","coaching classes","healthcare clinic","home cleaning","real estate","legal services","event services","packers and movers","industrial supplier","construction services","beauty salon"];
 for(const category of categories){
  const queries=buildTargetedPublicPostQueries(category,"Baner, Pune;Wakad, Pune;Andheri, Mumbai",[category],[]);
  const selected=selectBalancedPublicPostSearchQueries(queries,0,4);
  if(selected.some(query=>!query.startsWith('"Baner Pune" '))) throw new Error("Location scope drift for "+category);
 }
});

Deno.test("balanced selector handles invalid seed and limit without selecting unintended locations", () => {
 const queries=buildTargetedPublicPostQueries("AC repair","Baner, Pune;Wakad, Pune",[ "AC repair" ],[]);
 const selected=selectBalancedPublicPostSearchQueries(queries,NaN,NaN);
 if(selected.length!==0) throw new Error("Invalid host limit should safely select no queries");
 const negative=selectBalancedPublicPostSearchQueries(queries,-1,4);
 if(negative.some(query=>!query.startsWith('"Baner Pune" '))) throw new Error("Negative seed changed locality unexpectedly");
});


Deno.test("India-wide public-post search expands to city-specific coverage instead of literal country-only queries", () => {
  const queries = buildPublicPostQueries("plumbing service", "India", ["plumber"], []);
  for (const city of ["Mumbai", "Delhi", "Bengaluru", "Pune", "Jaipur", "Kochi", "Guwahati", "Visakhapatnam"]) {
    if (!queries.some(query => query.startsWith(city + " "))) throw new Error("India-wide search omitted city " + city);
  }
  if (queries.some(query => query.startsWith("India "))) throw new Error("Country-only query would miss posts that mention only their city");
});
Deno.test("India-wide targeted public-post lanes rotate across city targets and approved hosts", () => {
  const queries = buildTargetedPublicPostQueries("plumbing service", "India", ["plumber"], []);
  const selected = selectBalancedPublicPostSearchQueries(queries, 11, 4);
  if (selected.length !== 4) throw new Error("Expected four balanced platform lanes");
  for (const host of ["site:linkedin.com/posts", "site:x.com", "site:quora.com", "site:bsky.app/profile"]) {
    if (!selected.some(query => query.includes(host))) throw new Error("India-wide lane omitted " + host);
  }
  if (selected.some(query => query.startsWith('"India" '))) throw new Error("Targeted query retained country-only prefix");
});
Deno.test("India-wide Bluesky search queries include city context", () => {
  const queries = buildBlueskyPostQueries("plumbing service", "India", ["plumber"], []);
  for (const city of ["Mumbai", "Delhi", "Pune", "Kochi", "Mangalore"]) {
    if (!queries.some(query => query.startsWith(city + " "))) throw new Error("Bluesky city lane missing " + city);
  }
});
Deno.test("India-wide query rotation stays within the requested provider query budget", () => {
  const queries = buildBlueskyPostQueries("plumbing service", "India", ["plumber"], []);
  const rotated = rotateLocationCoverageQueries(queries, "India", 17, 3);
  if (rotated.length !== 3) throw new Error("Nationwide rotation exceeded provider query budget: " + rotated.length);
  if (rotated.some(query => !/^(Mumbai|Delhi|New Delhi|Bengaluru|Chennai|Hyderabad|Kolkata|Ahmedabad|Pune|Jaipur|Lucknow|Surat|Kanpur|Nagpur|Indore|Bhopal|Patna|Vadodara|Ghaziabad|Ludhiana|Agra|Nashik|Faridabad|Meerut|Rajkot|Varanasi|Srinagar|Aurangabad|Dhanbad|Amritsar|Allahabad|Ranchi|Howrah|Coimbatore|Jabalpur|Gwalior|Vijayawada|Jodhpur|Madurai|Raipur|Kota|Guwahati|Chandigarh|Thiruvananthapuram|Mysuru|Noida|Gurugram|Visakhapatnam|Kochi|Mangalore) /.test(query))) {
    throw new Error("Nationwide query escaped Indian city target list");
  }
});
Deno.test("India-wide query rotation is deterministic per scan seed", () => {
  const queries = buildBlueskyPostQueries("plumbing service", "India", ["plumber"], []);
  const first = rotateLocationCoverageQueries(queries, "India", 9, 3);
  const second = rotateLocationCoverageQueries(queries, "India", 9, 3);
  if (JSON.stringify(first) !== JSON.stringify(second)) throw new Error("Same seed changed nationwide city allocation");
});
Deno.test("India-wide query rotation advances city coverage on the next scan", () => {
  const queries = buildBlueskyPostQueries("plumbing service", "India", ["plumber"], []);
  const first = rotateLocationCoverageQueries(queries, "India", 0, 3);
  const second = rotateLocationCoverageQueries(queries, "India", 3, 3);
  if (JSON.stringify(first) === JSON.stringify(second)) throw new Error("Nationwide city allocation did not rotate");
});
Deno.test("Bharat alias expands to city coverage", () => {
  const queries = buildTargetedPublicPostQueries("solar installation", "Bharat", ["solar installer"], []);
  if (!queries.some(query => query.startsWith('"Mumbai" ')) || !queries.some(query => query.startsWith('"Pune" '))) {
    throw new Error("Bharat alias did not expand into city targets");
  }
});
Deno.test("All India alias expands to city coverage", () => {
  const queries = buildPublicPostQueries("home cleaning", "All India", ["home cleaning"], []);
  if (!queries.some(query => query.startsWith("Mumbai ")) || !queries.some(query => query.startsWith("Pune "))) {
    throw new Error("All India alias did not expand into city targets");
  }
});
Deno.test("configured city target remains exact and is not expanded to unrelated cities", () => {
  const queries = buildTargetedPublicPostQueries("plumbing service", "Pune, Maharashtra, India", ["plumber"], []);
  if (!queries.some(query => query.startsWith('"Pune" '))) throw new Error("Configured Pune lane missing");
  if (queries.some(query => query.startsWith('"Mumbai" '))) throw new Error("Pune-only target expanded to Mumbai");
});
Deno.test("multi-city user scope remains unchanged by nationwide expansion", () => {
  const queries = buildPublicPostQueries("plumbing service", "Pune;Mumbai", ["plumber"], []);
  if (!queries.some(query => query.startsWith("Pune "))) throw new Error("Pune target missing");
  if (!queries.some(query => query.startsWith("Mumbai "))) throw new Error("Mumbai target missing");
  if (queries.some(query => query.startsWith("Delhi "))) throw new Error("Unrequested Delhi target added");
});


Deno.test("locality normalizer does not recursively expand nationwide aliases", () => {
  if (normalizeSearchArea("India") !== "India") throw new Error("India alias must remain a scalar locality before expansion");
  if (normalizeSearchArea("Bharat") !== "Bharat") throw new Error("Bharat alias must remain a scalar locality before expansion");
  if (normalizeSearchArea("Pune, Maharashtra, India") !== "Pune") throw new Error("City normalization changed configured locality");
});
Deno.test("nationwide city expansion is applied once by public-post query builders", () => {
  const india = buildPublicPostQueries("plumbing service", "India", ["plumber"], []);
  const bharat = buildPublicPostQueries("plumbing service", "Bharat", ["plumber"], []);
  if (!india.some(query => query.startsWith("Mumbai ")) || !bharat.some(query => query.startsWith("Mumbai "))) {
    throw new Error("Nationwide alias failed to reach city-specific public-post query builder");
  }
  if (india.some(query => query.startsWith("(")) || bharat.some(query => query.startsWith("("))) {
    throw new Error("Recursive alias expansion leaked an OR expression into the locality prefix");
  }
});
Deno.test("nationwide target rotation emits city lanes within the provider budget", () => {
  const queries = buildBlueskyPostQueries("plumbing service", "India", ["plumber"], []);
  const rotated = rotateLocationCoverageQueries(queries, "India", 0, 3);
  if (rotated.length !== 3) throw new Error("Expected exactly three city lanes");
  if (new Set(rotated).size !== 3) throw new Error("City rotation returned duplicate lanes");
  if (rotated.some(query => !["Mumbai","Delhi","New Delhi","Bengaluru","Chennai","Hyderabad","Kolkata","Ahmedabad","Pune","Jaipur","Lucknow","Surat","Kanpur","Nagpur","Indore","Bhopal","Patna","Vadodara","Ghaziabad","Ludhiana","Agra","Nashik","Faridabad","Meerut","Rajkot","Varanasi","Srinagar","Aurangabad","Dhanbad","Amritsar","Allahabad","Ranchi","Howrah","Coimbatore","Jabalpur","Gwalior","Vijayawada","Jodhpur","Madurai","Raipur","Kota","Guwahati","Chandigarh","Thiruvananthapuram","Mysuru","Noida","Gurugram","Visakhapatnam","Kochi","Mangalore"].some(city => query.startsWith(city + " ")))) {
    throw new Error("Rotation emitted a query outside the approved India city list");
  }
});
