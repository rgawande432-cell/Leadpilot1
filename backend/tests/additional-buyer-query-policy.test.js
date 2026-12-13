import test from "node:test";
import assert from "node:assert/strict";
import { buildAdditionalBuyerQueries } from "../../supabase/functions/leadpilot-discovery-worker/additional-buyer-query-policy.js";

const cases = [
  ["water purifier", ["need an RO water purifier for my home", "looking for water purifier installation", "request a water purifier service quote", "need RO filter replacement at home"]],
  ["CCTV security camera", ["need CCTV cameras for my home", "looking for CCTV installation service", "request a security camera quotation", "need CCTV maintenance for my office"]],
  ["broadband internet service", ["need a broadband connection at home", "looking for fiber internet in my area", "compare home Wi-Fi installation plans", "request an office internet connection quote"]],
  ["interior design", ["looking for an interior designer for my home", "need a modular kitchen quotation", "planning home interiors and need an estimate", "looking for an interior design consultation"]],
  ["appliance repair", ["need washing machine repair at home", "looking for refrigerator repair service", "need AC repair technician this week", "request a home appliance repair quote"]],
];

test("adds twenty category-specific buyer requests across five underserved service categories", () => {
  for (const [category, phrases] of cases) {
    const queries = buildAdditionalBuyerQueries(category, "Pune, Maharashtra", "bluesky");
    for (const phrase of phrases) assert.ok(queries.some((query) => query.includes(phrase)), category + " missing " + phrase);
  }
});

test("web query expansion covers all four already-approved public-post hosts", () => {
  const queries = buildAdditionalBuyerQueries("CCTV security camera", "Pune, Maharashtra");
  for (const host of ["linkedin.com/posts", "x.com", "quora.com", "bsky.app/profile"]) {
    assert.ok(queries.some((query) => query.includes("site:" + host)), "missing " + host);
  }
});

test("multi-city query packs preserve each configured location independently", () => {
  const queries = buildAdditionalBuyerQueries("water purifier", "Pune, Maharashtra;Nashik, Maharashtra");
  assert.ok(queries.some((query) => query.startsWith('"Pune" ')));
  assert.ok(queries.some((query) => query.startsWith('"Nashik" ')));
  assert.ok(queries.every((query) => !query.includes("Pune OR Nashik")));
});

test("web query expansion keeps buyer-noise exclusions and provider length bounds", () => {
  const queries = buildAdditionalBuyerQueries("interior design", "Baner, Pune, Maharashtra");
  assert.ok(queries.length > 0);
  assert.ok(queries.every((query) => query.length <= 220));
  assert.ok(queries.every((query) => query.includes("-jobs -careers -vacancies -recruitment")));
  assert.ok(queries.every((query) => query.includes('"Baner Pune"')));
});

test("Bluesky queries use plain text without web search operators", () => {
  const queries = buildAdditionalBuyerQueries("broadband internet service", "Pune;Mumbai", "bluesky");
  assert.ok(queries.length > 0);
  assert.ok(queries.every((query) => query.length <= 180));
  assert.ok(queries.every((query) => !/\bOR\b/i.test(query) && !/\bsite:/i.test(query) && !/[()]/.test(query)));
  assert.ok(queries.some((query) => query.startsWith("Pune ")));
  assert.ok(queries.some((query) => query.startsWith("Mumbai ")));
});

test("unmatched categories do not receive irrelevant category phrases", () => {
  assert.deepEqual(buildAdditionalBuyerQueries("footwear", "Pune"), []);
});


test("normalizes configured locations across all Indian states and union territories", () => {
  const stateTargets = [
    "Ahmedabad, Gujarat", "Patna, Bihar", "Jaipur, Rajasthan", "Lucknow, Uttar Pradesh",
    "Bhopal, Madhya Pradesh", "Chandigarh, Punjab", "Kochi, Kerala", "Bengaluru, Karnataka",
    "Chennai, Tamil Nadu", "Hyderabad, Telangana", "Kolkata, West Bengal", "Bhubaneswar, Odisha",
    "Ranchi, Jharkhand", "Raipur, Chhattisgarh", "Panaji, Goa", "Shimla, Himachal Pradesh",
    "Dehradun, Uttarakhand", "Gurugram, Haryana", "Itanagar, Arunachal Pradesh", "Dispur, Assam",
    "Imphal, Manipur", "Shillong, Meghalaya", "Aizawl, Mizoram", "Kohima, Nagaland",
    "Gangtok, Sikkim", "Agartala, Tripura", "Jammu, Jammu and Kashmir", "Leh, Ladakh",
    "Puducherry, Puducherry", "New Delhi, Delhi", "Amaravati, Andhra Pradesh",
  ];
  for (const target of stateTargets) {
    const queries = buildAdditionalBuyerQueries("CCTV security camera", target);
    const city = target.split(",")[0];
    assert.ok(queries.some((query) => query.startsWith('"' + city + '" ')), "missing city " + city);
    assert.ok(queries.every((query) => !query.startsWith('"' + city + " " + target.split(",")[1].trim() + '"')), "state leaked into location for " + target);
  }
});

test("supports pipe-separated areas and removes duplicate normalized locations", () => {
  const queries = buildAdditionalBuyerQueries(
    "water purifier",
    "Pune, Maharashtra, India|Pune, Maharashtra|Nashik, Maharashtra, India",
  );
  assert.ok(queries.some((query) => query.startsWith('"Pune" ')));
  assert.ok(queries.some((query) => query.startsWith('"Nashik" ')));
  assert.equal(queries.filter((query) => query.startsWith('"Pune" ')).length, 32);
});

test("Bluesky location and phrase whitespace is normalized", () => {
  const queries = buildAdditionalBuyerQueries("appliance repair", "Pune, Maharashtra;Nashik, Maharashtra", "bluesky");
  assert.ok(queries.every((query) => !/\\s{2,}/.test(query)));
  assert.ok(queries.every((query) => query.length <= 180));
});

test("state and country suffixes do not become false city targets", () => {
  const queries = buildAdditionalBuyerQueries("interior design", "Pune, Maharashtra, India;Mumbai, Maharashtra, India");
  assert.ok(queries.every((query) => !query.startsWith('"Maharashtra"') && !query.startsWith('"India"')));
});


test("regional category phrases include Hindi Marathi and Hinglish buyer requests", () => {
  const regional = [
    ["water purifier", "मुझे घर के लिए RO purifier चाहिए", "मला RO water purifier पाहिजे"],
    ["CCTV security camera", "घर के लिए CCTV लगवाना है", "मला CCTV camera बसवायचे आहेत"],
    ["broadband internet service", "घर पर broadband connection चाहिए", "मला नवीन broadband connection पाहिजे"],
    ["interior design", "मुझे घर का interior करवाना है", "मला घराचे interior design करून पाहिजे"],
    ["appliance repair", "घर पर washing machine repair करवाना है", "मला AC repair service पाहिजे"],
  ];
  for (const [category, hindi, marathi] of regional) {
    const queries = buildAdditionalBuyerQueries(category, "Pune, Maharashtra", "bluesky");
    assert.ok(queries.some((query) => query.includes(hindi)), category + " Hindi phrase missing");
    assert.ok(queries.some((query) => query.includes(marathi)), category + " Marathi phrase missing");
  }
});

test("localized search phrases remain within provider query length limits", () => {
  const categories = cases.map(([category]) => category);
  for (const category of categories) {
    const web = buildAdditionalBuyerQueries(category, "Visakhapatnam, Andhra Pradesh");
    const bluesky = buildAdditionalBuyerQueries(category, "Visakhapatnam, Andhra Pradesh", "bluesky");
    assert.ok(web.every((query) => query.length <= 220), category + " web query too long");
    assert.ok(bluesky.every((query) => query.length <= 180), category + " Bluesky query too long");
  }
});
