import { isExplicitIndianPincode, matchSourceLocationEvidence, parseIndianServiceAreas, isNationwideIndiaScope, matchIndiaLocationEvidence } from "./location-evidence-policy.js";

Deno.test("parses Indian city and state service areas without treating state as city", () => {
  const areas = parseIndianServiceAreas(["Pune, Maharashtra, India", "Mumbai, Maharashtra", "Pune, Maharashtra"]);
  if (areas.length !== 2 || areas[0].city !== "Pune" || areas[0].state !== "Maharashtra" || areas[1].city !== "Mumbai") {
    throw new Error("Indian service area parsing failed: " + JSON.stringify(areas));
  }
});

Deno.test("matches only explicit whole-city evidence in source text", () => {
  const yes = matchSourceLocationEvidence("Need a contractor in Pune for my new home.", ["Pune, Maharashtra"]);
  const no = matchSourceLocationEvidence("Need a contractor; Pune is not mentioned here: Puneet lives elsewhere.", ["Pune, Maharashtra"]);
  if (!yes.matched || yes.matches[0].evidence !== "source_text_exact_city" || no.matched) {
    throw new Error("Exact city evidence boundary matching failed");
  }
});

Deno.test("does not invent locality evidence from query context alone", () => {
  const result = matchSourceLocationEvidence("Looking for a civil contractor near my home.", ["Pune, Maharashtra"]);
  if (result.matched || result.reason !== "source_location_not_found") {
    throw new Error("Location must be present in source text to count as source evidence");
  }
});

Deno.test("extracts only explicit six-digit Indian pincodes", () => {
  if (isExplicitIndianPincode("Pune 411001") !== "411001") throw new Error("Valid pincode not detected");
  if (isExplicitIndianPincode("Pune 011001") !== null) throw new Error("Invalid leading-zero pincode accepted");
  if (isExplicitIndianPincode("Pune 41100") !== null) throw new Error("Short pincode accepted");
});


test("worker applies source-backed configured service-area evidence before qualification", async () => {
  const { readFile } = await import("node:fs/promises");
  const worker = await readFile(new URL("./index.ts", import.meta.url), "utf8");
  assert.match(worker, /parseIndianServiceAreas\(cfg\.area\|\|biz\.location\|\|""\)/);
  assert.match(worker, /nationwideIndia\?matchIndiaLocationEvidence\(sourceLocationText\):matchSourceLocationEvidence\(sourceLocationText,configuredServiceAreas\)/);
  assert.match(worker, /source_location_not_found/);
  assert.match(worker, /heur=classify\(evidence,terms,area,item\.date,false\)/);
  assert.match(worker, /if\(\(nationwideIndia\|\|configuredServiceAreas\.length\)&&!locationEvidence\.matched\)/);
  assert.doesNotMatch(worker, /const queryAreaCovered=queryCoversTargetArea\(item\.query,area\)/);
});


// City-level source evidence coverage for Indian service-area qualification.
Deno.test("matches source locality evidence for Mumbai", () => {
 const result=matchSourceLocationEvidence("Need a plumber in Mumbai.",["Mumbai, India"]);
 if(!result.matched||result.matches[0]?.city!=="Mumbai") throw new Error("Source locality not detected for Mumbai: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Delhi", () => {
 const result=matchSourceLocationEvidence("Looking for a dentist in Delhi.",["Delhi, India"]);
 if(!result.matched||result.matches[0]?.city!=="Delhi") throw new Error("Source locality not detected for Delhi: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Bengaluru", () => {
 const result=matchSourceLocationEvidence("Need an electrician in Bengaluru.",["Bengaluru, India"]);
 if(!result.matched||result.matches[0]?.city!=="Bengaluru") throw new Error("Source locality not detected for Bengaluru: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Chennai", () => {
 const result=matchSourceLocationEvidence("Searching for a photographer in Chennai.",["Chennai, India"]);
 if(!result.matched||result.matches[0]?.city!=="Chennai") throw new Error("Source locality not detected for Chennai: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Hyderabad", () => {
 const result=matchSourceLocationEvidence("Need a home cleaner in Hyderabad.",["Hyderabad, India"]);
 if(!result.matched||result.matches[0]?.city!=="Hyderabad") throw new Error("Source locality not detected for Hyderabad: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Kolkata", () => {
 const result=matchSourceLocationEvidence("Looking for a car mechanic in Kolkata.",["Kolkata, India"]);
 if(!result.matched||result.matches[0]?.city!=="Kolkata") throw new Error("Source locality not detected for Kolkata: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Ahmedabad", () => {
 const result=matchSourceLocationEvidence("Need an architect in Ahmedabad.",["Ahmedabad, India"]);
 if(!result.matched||result.matches[0]?.city!=="Ahmedabad") throw new Error("Source locality not detected for Ahmedabad: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Jaipur", () => {
 const result=matchSourceLocationEvidence("Looking for an event planner in Jaipur.",["Jaipur, India"]);
 if(!result.matched||result.matches[0]?.city!=="Jaipur") throw new Error("Source locality not detected for Jaipur: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Lucknow", () => {
 const result=matchSourceLocationEvidence("Need a tax consultant in Lucknow.",["Lucknow, India"]);
 if(!result.matched||result.matches[0]?.city!=="Lucknow") throw new Error("Source locality not detected for Lucknow: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Nagpur", () => {
 const result=matchSourceLocationEvidence("Looking for AC repair in Nagpur.",["Nagpur, India"]);
 if(!result.matched||result.matches[0]?.city!=="Nagpur") throw new Error("Source locality not detected for Nagpur: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Nashik", () => {
 const result=matchSourceLocationEvidence("Need a wedding photographer in Nashik.",["Nashik, India"]);
 if(!result.matched||result.matches[0]?.city!=="Nashik") throw new Error("Source locality not detected for Nashik: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Thane", () => {
 const result=matchSourceLocationEvidence("Looking for a tutor in Thane.",["Thane, India"]);
 if(!result.matched||result.matches[0]?.city!=="Thane") throw new Error("Source locality not detected for Thane: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Pimpri-Chinchwad", () => {
 const result=matchSourceLocationEvidence("Need a packers and movers service in Pimpri-Chinchwad.",["Pimpri-Chinchwad, India"]);
 if(!result.matched||result.matches[0]?.city!=="Pimpri-Chinchwad") throw new Error("Source locality not detected for Pimpri-Chinchwad: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Surat", () => {
 const result=matchSourceLocationEvidence("Looking for a furniture shop in Surat.",["Surat, India"]);
 if(!result.matched||result.matches[0]?.city!=="Surat") throw new Error("Source locality not detected for Surat: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Indore", () => {
 const result=matchSourceLocationEvidence("Need a pest control service in Indore.",["Indore, India"]);
 if(!result.matched||result.matches[0]?.city!=="Indore") throw new Error("Source locality not detected for Indore: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Bhopal", () => {
 const result=matchSourceLocationEvidence("Looking for a solar installer in Bhopal.",["Bhopal, India"]);
 if(!result.matched||result.matches[0]?.city!=="Bhopal") throw new Error("Source locality not detected for Bhopal: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Kochi", () => {
 const result=matchSourceLocationEvidence("Need a physiotherapist in Kochi.",["Kochi, India"]);
 if(!result.matched||result.matches[0]?.city!=="Kochi") throw new Error("Source locality not detected for Kochi: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Coimbatore", () => {
 const result=matchSourceLocationEvidence("Looking for a diagnostic centre in Coimbatore.",["Coimbatore, India"]);
 if(!result.matched||result.matches[0]?.city!=="Coimbatore") throw new Error("Source locality not detected for Coimbatore: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Vadodara", () => {
 const result=matchSourceLocationEvidence("Need a caterer in Vadodara.",["Vadodara, India"]);
 if(!result.matched||result.matches[0]?.city!=="Vadodara") throw new Error("Source locality not detected for Vadodara: "+JSON.stringify(result));
});

Deno.test("matches source locality evidence for Visakhapatnam", () => {
 const result=matchSourceLocationEvidence("Looking for an interior designer in Visakhapatnam.",["Visakhapatnam, India"]);
 if(!result.matched||result.matches[0]?.city!=="Visakhapatnam") throw new Error("Source locality not detected for Visakhapatnam: "+JSON.stringify(result));
});

Deno.test("rejects locality substring Puneville", () => {
 const result=matchSourceLocationEvidence("Need a service in "+"Puneville"+".",["Pune, India"]);
 if(result.matched) throw new Error("Substring was incorrectly accepted as a city: "+JSON.stringify(result));
});

Deno.test("rejects locality substring Puneet", () => {
 const result=matchSourceLocationEvidence("Need a service in "+"Puneet"+".",["Pune, India"]);
 if(result.matched) throw new Error("Substring was incorrectly accepted as a city: "+JSON.stringify(result));
});

Deno.test("rejects locality substring Mumbaiya", () => {
 const result=matchSourceLocationEvidence("Need a service in "+"Mumbaiya"+".",["Mumbai, India"]);
 if(result.matched) throw new Error("Substring was incorrectly accepted as a city: "+JSON.stringify(result));
});

Deno.test("rejects locality substring BengaluruCentrality", () => {
 const result=matchSourceLocationEvidence("Need a service in "+"BengaluruCentrality"+".",["Bengaluru, India"]);
 if(result.matched) throw new Error("Substring was incorrectly accepted as a city: "+JSON.stringify(result));
});

Deno.test("country-only service area does not become a fake city", () => {
 const result=parseIndianServiceAreas("India");
 if(result.length!==0) throw new Error("Country-only scope was parsed as a city: "+JSON.stringify(result));
});

Deno.test("state-only service area does not become a fake city", () => {
 const result=parseIndianServiceAreas("Maharashtra");
 if(result.length!==0) throw new Error("State-only scope was parsed as a city: "+JSON.stringify(result));
});



Deno.test("100-case Indian locality evidence matrix accepts exact city mentions and rejects embedded substrings", () => {
 const cities = ["Pune","Mumbai","Nashik","Nagpur","Thane","Delhi","New Delhi","Bengaluru","Chennai","Hyderabad","Kolkata","Ahmedabad","Jaipur","Lucknow","Indore","Bhopal","Surat","Vadodara","Kochi","Coimbatore","Visakhapatnam","Patna","Ranchi","Guwahati","Mysuru"];
 let checks = 0;
 for (const city of cities) {
  const area = [city, "India"];
  const positive = [
   "Need a local service in " + city + ".",
   "LOOKING FOR A PROVIDER IN " + city.toUpperCase() + "!",
   "Can anyone recommend someone, " + city + "?",
  ];
  for (const text of positive) {
   const result = matchSourceLocationEvidence(text, [area.join(", ")]);
   if (!result.matched || result.matches[0]?.city !== city) throw new Error("Expected exact locality evidence for " + city + ": " + JSON.stringify(result));
   checks++;
  }
  const negative = city.replace(/[^a-z]/gi, "") + "ville";
  const result = matchSourceLocationEvidence("Need a provider in " + negative + ".", [area.join(", ")]);
  if (result.matched) throw new Error("Accepted locality substring for " + city + ": " + negative);
  checks++;
 }
 if (checks !== 100) throw new Error("Expected 100 locality checks, received " + checks);
});


Deno.test("recognizes Hindi, Marathi, and regional-script aliases for 25 Indian service cities", () => {
 const cases = [
  ["Pune","पुणे"],["Mumbai","मुंबई"],["Nashik","नाशिक"],["Nagpur","नागपूर"],["Thane","ठाणे"],
  ["Delhi","दिल्ली"],["New Delhi","नई दिल्ली"],["Bengaluru","ಬೆಂಗಳೂರು"],["Chennai","சென்னை"],["Hyderabad","हैदराबाद"],
  ["Kolkata","কলকাতা"],["Ahmedabad","अहमदाबाद"],["Jaipur","जयपुर"],["Lucknow","लखनऊ"],["Indore","इंदौर"],
  ["Bhopal","भोपाल"],["Surat","સુરત"],["Vadodara","વડોદરા"],["Kochi","കൊച്ചി"],["Coimbatore","கோயம்புத்தூர்"],
  ["Visakhapatnam","విశాఖపట్నం"],["Patna","पटना"],["Ranchi","रांची"],["Guwahati","गुवाहाटी"],["Mysuru","ಮೈಸೂರು"]
 ];
 let checks = 0;
 for (const [city, alias] of cases) {
  const result = matchSourceLocationEvidence("Need a service provider in " + alias + " please.", [city + ", India"]);
  if (!result.matched || result.matches[0]?.city !== city || result.matches[0]?.evidence !== "source_text_city_alias") {
   throw new Error("Regional city alias not recognized for " + city + ": " + JSON.stringify(result));
  }
  checks++;
 }
 if (checks !== 25) throw new Error("Expected 25 regional city alias checks, received " + checks);
});

Deno.test("India-wide scope is recognized without broadening city-specific scopes",()=>{
 for(const scope of ["India","Bharat","All India","Pan India","India-wide"])if(!isNationwideIndiaScope(scope))throw new Error("Nationwide alias missed: "+scope);
 for(const scope of ["Pune, Maharashtra, India","Pune;Mumbai"])if(isNationwideIndiaScope(scope))throw new Error("Local scope broadened: "+scope);
});
Deno.test("nationwide qualification requires Indian location evidence across 25 localities",()=>{
 const places=["Mumbai","Delhi","Bengaluru","Chennai","Hyderabad","Kolkata","Ahmedabad","Pune","Jaipur","Lucknow","Surat","Kanpur","Nagpur","Indore","Bhopal","Patna","Vadodara","Ludhiana","Agra","Nashik","Faridabad","Meerut","Rajkot","Varanasi","Kochi"];
 for(const place of places)if(!matchIndiaLocationEvidence("Need a plumber in "+place).matched)throw new Error("Indian city not recognized: "+place);
});
Deno.test("nationwide qualification rejects foreign locations and locationless posts",()=>{
 for(const text of ["Need a plumber in London, UK","Looking for a dentist in Dubai","Need electrician in New York","Need a plumber urgently","Please quote for industrial valves"])
  if(matchIndiaLocationEvidence(text).matched)throw new Error("Non-India evidence incorrectly accepted: "+text);
});
Deno.test("Indian state and PIN evidence qualifies smaller towns without guessing their city",()=>{
 for(const text of ["Need a supplier in Satara, Maharashtra","Looking for service in Baramati, Maharashtra","Delivery PIN 411001"])
  if(!matchIndiaLocationEvidence(text).matched)throw new Error("India context missed: "+text);
});
Deno.test("Hindi and Marathi location aliases qualify",()=>{
 for(const text of ["मुझे पुणे में plumber चाहिए","मुंबईत electrician पाहिजे"])
  if(!matchIndiaLocationEvidence(text).matched)throw new Error("Regional location alias missed: "+text);
});
Deno.test("foreign location cannot pass merely because India is the configured search scope",()=>{
 const scope="India",source="Looking for a plumber in London, UK";
 if(!isNationwideIndiaScope(scope)||matchIndiaLocationEvidence(source).matched)throw new Error("Foreign buyer was not held out of India-wide prospects");
});

Deno.test("recognizes explicit India references and rejects embedded word fragments",()=>{
 for(const text of ["Need a supplier anywhere in India","Buyer from Bharat","Indian buyer looking for a plumber","भारत में plumber चाहिए"])
  if(!matchIndiaLocationEvidence(text).matched)throw new Error("Explicit India evidence missed: "+text);
 for(const text of ["Indianapolis buyer request","Need an item called IndiaInk"])
  if(matchIndiaLocationEvidence(text).matched)throw new Error("Embedded word fragment incorrectly accepted: "+text);
});
Deno.test("requires PIN or postal-code context before six digits count as India evidence",()=>{
 for(const text of ["Delivery PIN 411001","Pincode: 560001","Postal code 110001","PIN-400001"])
  if(!matchIndiaLocationEvidence(text).matched)throw new Error("Contextual Indian PIN missed: "+text);
 for(const text of ["Budget is 411001 rupees","Order number 560001","Need a product model 110001"])
  if(matchIndiaLocationEvidence(text).matched)throw new Error("Unrelated six-digit number accepted: "+text);
});
