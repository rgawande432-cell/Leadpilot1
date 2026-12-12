import {
  normalizeSearchArea,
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
  for (const term of ["-jobs", "-hiring", "-tender", "-testimonial", "-completed", "-portfolio"]) {
    if (!selected.includes(term)) throw new Error("Buyer-noise exclusion missing: " + term);
  }
});
