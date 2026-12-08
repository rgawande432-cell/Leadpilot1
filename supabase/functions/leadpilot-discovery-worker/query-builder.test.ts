import {
  normalizeSearchArea,
  buildPublicPostQueries,
  rotateLocationCoverageQueries,
  queryCoversTargetArea,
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
