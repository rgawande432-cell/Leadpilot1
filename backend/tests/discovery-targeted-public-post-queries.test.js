import test from "node:test";
import assert from "node:assert/strict";
import { buildTargetedPublicPostQueries, rotateLocationCoverageQueries } from "../../supabase/functions/leadpilot-discovery-worker/query-builder.js";
import { readFileSync } from "node:fs";

test("targeted SearXNG queries search approved public-post hosts with buying language", () => {
  const queries = buildTargetedPublicPostQueries(
    "Digital Marketing",
    "Pune, Maharashtra, India",
    ["digital marketing", "marketing agency", "SEO", "social media marketing"],
    ["Google Ads"],
  );
  assert.equal(queries.length, 4);
  assert.ok(queries.some(q => q.startsWith("site:linkedin.com/posts")));
  assert.ok(queries.some(q => q.startsWith("site:x.com")));
  assert.ok(queries.some(q => q.startsWith("site:quora.com")));
  assert.ok(queries.some(q => q.startsWith("site:bsky.app/profile")));
  assert.ok(queries.every(q => q.includes('"Pune"')));
  assert.ok(queries.every(q => /looking for|need|recommend|quotation/i.test(q)));
  assert.ok(queries.every(q => !/site:(facebook|instagram|reddit)\.com/i.test(q)));
});

test("targeted public-post queries cover every configured city", () => {
  const area = "Pune, Maharashtra, India; Mumbai, Maharashtra, India; Nashik, Maharashtra, India";
  const queries = buildTargetedPublicPostQueries("Footwear", area, ["shoes", "sports shoes"], []);
  const selected = rotateLocationCoverageQueries(queries, area, 2, 2);
  for (const city of ["Pune", "Mumbai", "Nashik"]) {
    assert.ok(selected.some(q => q.includes('"' + city + '"')), city + " not covered");
  }
});

test("production discovery worker actually uses the targeted query builder", () => {
  const source = readFileSync(
    new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url),
    "utf8",
  );
  assert.match(source, /buildTargetedPublicPostQueries/);
  assert.match(source, /searxngQueries=rotateLocationCoverageQueries\(buildTargetedPublicPostQueries/);
  assert.match(source, /provider_queries:\[\.\.\.searxngQueries,\.\.\.blueskyQueries\]/);
});
