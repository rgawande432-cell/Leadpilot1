import test from "node:test";
import assert from "node:assert/strict";
import { buildTargetedPublicPostQueries, selectBalancedPublicPostSearchQueries } from "./query-builder.js";

// Broad India-first category matrix: every business niche must retain local scope
// and produce public-post searches with a buyer/action phrase.
const cases = [
  ["footwear", "running shoes"],
  ["mobile electronics", "smartphone"],
  ["furniture", "sofa"],
  ["home appliances", "refrigerator"],
  ["solar installation", "solar panel"],
  ["jewellery", "gold jewellery"],
  ["beauty salon", "beauty salon"],
  ["restaurant and catering", "catering service"],
  ["automobile repair", "car repair"],
  ["coaching classes", "tuition classes"],
  ["healthcare clinic", "healthcare"],
  ["home cleaning", "cleaning"],
  ["pest control", "pest control"],
  ["real estate", "property"],
  ["legal services", "lawyer"],
  ["event services", "event"],
  ["packers and movers", "packers"],
  ["industrial supplier", "industrial equipment"],
  ["construction services", "builder"],
  ["digital marketing agency", "SEO"],
];

for (const [category, term] of cases) {
  test(`India-wide category coverage stays buyer-focused: ${category}`, () => {
    const queries = buildTargetedPublicPostQueries(category, "Nagpur, Maharashtra, India", [term], []);
    assert.ok(queries.length >= 4, "expected multiple targeted queries");
    assert.ok(queries.every((query) => query.startsWith('"Nagpur" ')), "query locality must remain intact");
    assert.ok(queries.every((query) => query.length <= 220), "provider query length must remain bounded");
    assert.ok(queries.every((query) => query.includes("site:")), "all candidate queries must stay on approved post hosts");
    assert.ok(queries.some((query) => /need|looking|buy|hire|quote|quotation|चाहिए|पाहिजे/i.test(query)), "must include a buyer/action phrase");
    const selected = selectBalancedPublicPostSearchQueries(queries, 0, 4);
    assert.ok(selected.length > 0, "balanced selector must retain at least one valid source lane");
    assert.ok(selected.every((query) => query.startsWith('"Nagpur" ')), "selector must not drift to another locality");
  });
}
