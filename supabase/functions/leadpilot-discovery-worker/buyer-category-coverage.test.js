import test from "node:test";
import assert from "node:assert/strict";
import { buildTargetedPublicPostQueries, selectBalancedPublicPostSearchQueries } from "./query-builder.js";
import { buildAdditionalBuyerQueries } from "./additional-buyer-query-policy.js";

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


const additionalCategoryCases = [
  ["pest control","pest control"],["plumbing service","plumber"],["electrician","electrician"],
  ["packers and movers","packers"],["car repair","car repair"],["bike repair","bike repair"],
  ["home cleaning","cleaning"],["house painting","painter"],["waterproofing","waterproofing"],
  ["solar installation","solar"],["event planner","event planner"],["wedding photographer","photographer"],
  ["bakery","bakery"],["pet grooming","pet grooming"],["dental clinic","dentist"],
  ["physiotherapy","physiotherapist"],["legal services","lawyer"],["accounting service","chartered accountant"],
  ["laundry","laundry"],["travel agency","travel agency"],["security agency","security guard"],
];

for (const [category, phrase] of additionalCategoryCases) {
  test(`additional buyer-intent phrases cover ${category}`, () => {
    const web = buildAdditionalBuyerQueries(category, "Nagpur, Maharashtra, India", "web");
    const bluesky = buildAdditionalBuyerQueries(category, "Nagpur, Maharashtra, India", "bluesky");
    assert.ok(web.length >= 8, "expected multiple approved-host buyer searches");
    assert.ok(web.every((query) => query.startsWith('"Nagpur" ')), "web queries must retain locality");
    assert.ok(web.every((query) => query.length <= 220), "web query length must remain bounded");
    assert.ok(web.every((query) => query.includes("site:")), "web searches must stay on approved post hosts");
    assert.ok(web.some((query) => query.toLowerCase().includes(phrase)), "category-specific phrase must be present");
    assert.ok(bluesky.length >= 4, "expected Bluesky buyer searches");
    assert.ok(bluesky.every((query) => query.startsWith("Nagpur ")), "Bluesky queries must retain locality");
    assert.ok(bluesky.every((query) => query.length <= 180), "Bluesky query length must remain bounded");
  });
}
