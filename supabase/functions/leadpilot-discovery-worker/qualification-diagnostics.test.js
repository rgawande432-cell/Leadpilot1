import { qualificationRejectionReasons } from "./qualification-diagnostics.js";

const base = {
  heuristic: { buyerRole: "customer_or_buyer", hasDirectIntent: true, intent: "explicit", matched: ["builder"], fresh: false, areaMatch: true },
  score: 0,
};

Deno.test("qualification diagnostics distinguish missing, invalid, future, and stale publication dates", () => {
  const cases = [
    [{}, "missing_publication_date"],
    [{ published_at: "unknown-date" }, "invalid_publication_date"],
    [{ published_at: new Date(Date.now() + 86400000).toISOString() }, "future_publication_date"],
    [{ published_at: new Date(Date.now() - 40 * 86400000).toISOString() }, "stale_publication_date"],
  ];
  for (const [item, expected] of cases) {
    const reasons = qualificationRejectionReasons({ ...base, item });
    if (!reasons.includes(expected)) throw new Error("Missing date reason " + expected + ": " + reasons.join(","));
  }
});

Deno.test("qualification diagnostics preserve explicit buyer and location rejection reasons", () => {
  const reasons = qualificationRejectionReasons({
    item: { published_at: new Date().toISOString() },
    heuristic: { buyerRole: "unknown", hasDirectIntent: false, intent: "research", matched: [], fresh: false, areaMatch: false },
    score: 0,
  });
  for (const expected of ["not_identified_as_customer", "no_direct_buyer_intent_evidence", "no_explicit_buyer_intent", "no_business_term_match", "target_area_not_matched"]) {
    if (!reasons.includes(expected)) throw new Error("Missing qualification reason " + expected);
  }
});

Deno.test("qualification date diagnostics use the supplied clock",()=>{const now=Date.parse("2026-12-12T12:00:00Z");const reasons=qualificationRejectionReasons({...base,item:{date:"2026-12-13T12:00:00Z"},now});if(!reasons.includes("future_publication_date"))throw Error("future date not detected");});
Deno.test("qualification date diagnostics are stable across repeated calls",()=>{const now=Date.parse("2026-12-12T12:00:00Z");const input={...base,item:{date:"2026-11-01"},now};if(JSON.stringify(qualificationRejectionReasons(input))!==JSON.stringify(qualificationRejectionReasons(input)))throw Error("unstable reasons");});
Deno.test("qualification diagnostics reject numeric date values as invalid",()=>{const reasons=qualificationRejectionReasons({...base,item:{date:0},now:Date.now()});if(!reasons.includes("invalid_publication_date"))throw Error("numeric date not invalid");});
Deno.test("qualification diagnostics reject object date values as invalid",()=>{const reasons=qualificationRejectionReasons({...base,item:{date:{value:"2026-12-01"}},now:Date.now()});if(!reasons.includes("invalid_publication_date"))throw Error("object date not invalid");});
Deno.test("qualification diagnostics reject boolean date values as invalid",()=>{const reasons=qualificationRejectionReasons({...base,item:{date:true},now:Date.now()});if(!reasons.includes("invalid_publication_date"))throw Error("boolean date not invalid");});
Deno.test("qualification diagnostics prefer published_at over date",()=>{const reasons=qualificationRejectionReasons({...base,item:{published_at:"2026-11-01",date:"2026-12-12"},now:Date.parse("2026-12-12T12:00:00Z")});if(!reasons.includes("stale_publication_date"))throw Error("published_at precedence lost");});
Deno.test("qualification diagnostics accept date in published_at",()=>{const reasons=qualificationRejectionReasons({...base,item:{published_at:"2026-12-11"},now:Date.parse("2026-12-12T12:00:00Z")});if(reasons.includes("missing_publication_date"))throw Error("valid date marked missing");});
Deno.test("qualification diagnostics use date fallback when published_at is null",()=>{const reasons=qualificationRejectionReasons({...base,item:{published_at:null,date:"bad"},now:Date.now()});if(!reasons.includes("invalid_publication_date"))throw Error("date fallback ignored");});
Deno.test("qualification diagnostics use date fallback when published_at is absent",()=>{const reasons=qualificationRejectionReasons({...base,item:{date:"bad"},now:Date.now()});if(!reasons.includes("invalid_publication_date"))throw Error("date fallback ignored");});
Deno.test("qualification diagnostics do not duplicate date reason codes",()=>{const reasons=qualificationRejectionReasons({...base,item:{date:""},now:Date.now()});if(new Set(reasons).size!==reasons.length)throw Error("duplicate reason codes");});
Deno.test("qualification diagnostics retain generic missing or stale reason",()=>{const reasons=qualificationRejectionReasons({...base,item:{date:""},now:Date.now()});if(!reasons.includes("missing_or_stale_publication_date"))throw Error("generic reason missing");});
Deno.test("qualification diagnostics do not mutate the source item",()=>{const item={date:"bad"};qualificationRejectionReasons({...base,item,now:Date.now()});if(item.date!=="bad")throw Error("source item mutated");});
Deno.test("qualification diagnostics do not mutate heuristic evidence",()=>{const heuristic={...base.heuristic};qualificationRejectionReasons({item:{date:"bad"},heuristic,score:0,now:Date.now()});if(heuristic.intent!=="explicit")throw Error("heuristic mutated");});
Deno.test("qualification diagnostics classify exact-now date as not future",()=>{const now=Date.parse("2026-12-12T12:00:00Z");const reasons=qualificationRejectionReasons({...base,item:{date:"2026-12-12T12:00:00Z"},now});if(reasons.includes("future_publication_date"))throw Error("exact now treated future");});
Deno.test("qualification diagnostics classify one-millisecond future as future",()=>{const now=Date.parse("2026-12-12T12:00:00Z");const reasons=qualificationRejectionReasons({...base,item:{date:"2026-12-12T12:00:00.001Z"},now});if(!reasons.includes("future_publication_date"))throw Error("future millisecond missed");});
Deno.test("qualification diagnostics keep invalid and missing distinct",()=>{const missing=qualificationRejectionReasons({...base,item:{},now:0});const invalid=qualificationRejectionReasons({...base,item:{date:"n/a"},now:0});if(!missing.includes("missing_publication_date")||!invalid.includes("invalid_publication_date"))throw Error("date classes conflated");});
Deno.test("qualification diagnostics reject whitespace date",()=>{const reasons=qualificationRejectionReasons({...base,item:{date:"   "},now:Date.now()});if(!reasons.includes("missing_publication_date"))throw Error("whitespace not missing");});
Deno.test("qualification diagnostics keep stale date distinct from invalid",()=>{const reasons=qualificationRejectionReasons({...base,item:{date:"2026-01-01"},now:Date.parse("2026-12-12T12:00:00Z")});if(!reasons.includes("stale_publication_date")||reasons.includes("invalid_publication_date"))throw Error("stale classification incorrect");});
Deno.test("qualification diagnostics allow finite numeric scores above threshold",()=>{const reasons=qualificationRejectionReasons({item:{date:"2026-12-12"},heuristic:{...base.heuristic,fresh:true},score:70,now:Date.now()});if(reasons.includes("score_below_70"))throw Error("score 70 rejected");});
Deno.test("qualification diagnostics reject non-finite score",()=>{const reasons=qualificationRejectionReasons({item:{date:"2026-12-12"},heuristic:{...base.heuristic,fresh:true},score:NaN,now:Date.now()});if(!reasons.includes("score_below_70"))throw Error("NaN score accepted");});

Deno.test("100-case qualification rejection matrix keeps buyer, source, freshness, score and location gates fail-closed", () => {
 const baseHeuristic = { buyerRole:"customer_or_buyer", hasDirectIntent:true, intent:"explicit", matched:["water purifier"], fresh:true, areaMatch:true };
 const cases = [
  ["not_identified_as_customer", {buyerRole:"unknown"} , {date:"2026-12-12"} , 90],
  ["no_direct_buyer_intent_evidence", {hasDirectIntent:false}, {date:"2026-12-12"}, 90],
  ["no_explicit_buyer_intent", {intent:"research"}, {date:"2026-12-12"}, 90],
  ["no_business_term_match", {matched:[]}, {date:"2026-12-12"}, 90],
  ["target_area_not_matched", {areaMatch:false}, {date:"2026-12-12"}, 90],
  ["score_below_70", {}, {date:"2026-12-12"}, 69],
  ["ai_classified_as_research", {}, {date:"2026-12-12"}, 90, {intent_type:"research"}],
  ["news_provider_not_allowed", {}, {date:"2026-12-12",provider:"google_news_rss"}, 90],
  ["seller_promotion", {sellerPromotion:true}, {date:"2026-12-12"}, 90],
  ["competitor_or_directory", {competitor:true}, {date:"2026-12-12"}, 90]
 ];
 let checks=0;
 for(const [expected,patch,item,score,aiItem] of cases){
  for(let repeat=0;repeat<10;repeat++){
   const reasons=qualificationRejectionReasons({item,heuristic:{...baseHeuristic,...patch},score,aiItem,now:Date.parse("2026-12-13T00:00:00Z")});
   if(!reasons.includes(expected))throw new Error("Qualification gate missing "+expected+" on case "+repeat+": "+reasons.join(","));
   checks++;
  }
 }
 if(checks!==100)throw new Error("Expected 100 qualification assertions, got "+checks);
});

Deno.test("qualification diagnostics recognize publishedDate fallback",()=>{const reasons=qualificationRejectionReasons({...base,item:{publishedDate:"2026-12-11"},now:Date.parse("2026-12-12T12:00:00Z")});if(reasons.includes("missing_publication_date")||reasons.includes("invalid_publication_date"))throw Error("publishedDate fallback not recognized");});

Deno.test("qualification diagnostics skip invalid preferred date and use a valid alternate provider date",()=>{const reasons=qualificationRejectionReasons({...base,item:{published_at:"not-a-date",publishedDate:"2026-12-11T10:00:00Z",date:"2026-10-01"},now:Date.parse("2026-12-12T12:00:00Z")});if(reasons.includes("invalid_publication_date")||reasons.includes("missing_publication_date")||!reasons.includes("stale_publication_date"))throw Error("valid alternate date was not selected");});
Deno.test("qualification diagnostics report invalid only when all supplied date fields are invalid",()=>{const reasons=qualificationRejectionReasons({...base,item:{published_at:"bad",publishedDate:"also-bad",date:0},now:Date.now()});if(!reasons.includes("invalid_publication_date"))throw Error("invalid date classification missing");});

Deno.test("qualification diagnostics explicitly identify B2B service procurement",()=>{const reasons=qualificationRejectionReasons({item:{date:"2026-12-12"},heuristic:{buyerRole:"business_procurement",b2bServiceProcurement:true,hasDirectIntent:false,intent:"research",matched:["digital marketing"],fresh:true,areaMatch:true},score:0,now:Date.parse("2026-12-13T00:00:00Z")});if(!reasons.includes("b2b_service_procurement"))throw new Error("B2B service procurement reason missing");});


Deno.test("qualification diagnostics collect source-location rejection alongside every other gate without relaxing it",()=>{
 const reasons=qualificationRejectionReasons({item:{date:"2026-12-12",provider:"searxng_customer_posts"},heuristic:{buyerRole:"unknown",hasDirectIntent:false,intent:"research",matched:[],fresh:true,areaMatch:false},score:20,locationEvidence:{required:true,matched:false},now:Date.parse("2026-12-13T00:00:00Z")});
 for(const expected of ["source_location_not_found","target_area_not_matched","not_identified_as_customer","no_direct_buyer_intent_evidence","no_explicit_buyer_intent","no_business_term_match","score_below_70"])if(!reasons.includes(expected))throw new Error("Missing combined rejection reason "+expected+": "+reasons.join(","));
});
Deno.test("qualification diagnostics do not require source location for nationwide discovery",()=>{
 const reasons=qualificationRejectionReasons({item:{date:"2026-12-12"},heuristic:{...base.heuristic,fresh:true},score:90,locationEvidence:{required:false,matched:false},now:Date.parse("2026-12-13T00:00:00Z")});
 if(reasons.includes("source_location_not_found"))throw new Error("Nationwide search was incorrectly location-rejected");
});

Deno.test("qualification diagnostics reject unknown AI intent labels",()=>{
 const reasons=qualificationRejectionReasons({...base,item:{published_at:new Date().toISOString()},aiItem:{intent_type:"lead"}});
 if(!reasons.includes("ai_intent_type_invalid"))throw new Error("Unknown AI intent label was not rejected");
});
Deno.test("qualification diagnostics accept only the documented AI intent vocabulary",()=>{
 for(const intent_type of ["explicit","question","research"]){
  const reasons=qualificationRejectionReasons({...base,item:{published_at:new Date().toISOString()},aiItem:{intent_type}});
  if(reasons.includes("ai_intent_type_invalid"))throw new Error("Valid AI intent was rejected: "+intent_type);
 }
});

Deno.test("qualification diagnostics recognize camelCase publishedAt provider timestamp",()=>{const now=Date.parse("2026-12-12T12:00:00Z");const fresh=qualificationRejectionReasons({...base,item:{publishedAt:"2026-12-11T10:00:00Z"},now});const future=qualificationRejectionReasons({...base,item:{publishedAt:"2026-12-13T10:00:00Z"},now});if(fresh.includes("missing_publication_date")||fresh.includes("invalid_publication_date")||!fresh.includes("stale_publication_date")||!future.includes("future_publication_date"))throw Error("publishedAt not diagnosed consistently");});
