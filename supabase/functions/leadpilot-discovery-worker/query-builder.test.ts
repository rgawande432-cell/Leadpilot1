import {
  normalizeSearchArea,
  buildPublicPostQueries,
  rotateLocationCoverageQueries,
  queryCoversTargetArea,
  buildDiscoveryQueries,
  expandBuyerTerms,
  parseConfiguredSearchAreas,
  queryCoversTargetArea,
  buildTargetedPublicPostQueries,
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

Deno.test("configured search areas accept newline and pipe separators and remove duplicates", () => {
  const areas = parseConfiguredSearchAreas("Baner, Pune, Maharashtra;Wakad, Pune, Maharashtra\nAndheri, Mumbai, Maharashtra|Baner, Pune, Maharashtra");
  if (areas.join("|") !== "Baner Pune|Wakad Pune|Andheri Mumbai") {
    throw new Error("Configured search areas were not parsed and deduplicated consistently: " + areas.join("|"));
  }
});

Deno.test("India-wide search scope can qualify a query explicitly anchored to India", () => {
  if (!queryCoversTargetArea('"India" looking for a supplier site:linkedin.com/posts', "India")) {
    throw new Error("India-wide query was not recognized as matching the India target");
  }
  if (queryCoversTargetArea('"London" looking for a supplier site:linkedin.com/posts', "India")) {
    throw new Error("Non-India query incorrectly matched the India target");
  }
});

Deno.test("targeted post search rotates through configured category and service synonyms", () => {
  const queries = buildTargetedPublicPostQueries("Digital Marketing", "Pune, Maharashtra, India", ["SEO", "social media marketing"], ["Google Ads"]);
  const joined = queries.join(" ").toLowerCase();
  for (const term of ["seo", "social media marketing", "google ads"]) {
    if (!joined.includes(term)) throw new Error("Targeted search omitted configured term: " + term);
  }
});
