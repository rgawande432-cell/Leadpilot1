import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const rawSearchRenderer = html.slice(
  html.indexOf("async function loadRawSearches(){"),
  html.indexOf("async function loadGrowthEngine(){"),
);

test("Raw Searches hides unsafe, deferred and non-HTTPS legacy URLs without deleting records", () => {
  assert.match(rawSearchRenderer, /pornhub\.com/);
  assert.match(rawSearchRenderer, /facebook\.com/);
  assert.match(rawSearchRenderer, /blockedRawProviders/);
  assert.match(rawSearchRenderer, /google_news_rss/);
  assert.match(rawSearchRenderer, /free_multi/);
  assert.match(rawSearchRenderer, /serper google search api/);
  assert.match(rawSearchRenderer, /ai_discovery_jobs/);
  assert.match(rawSearchRenderer, /searxng_search_diagnostics/);
  assert.match(rawSearchRenderer, /rejectedIrrelevantCount/);
  assert.match(rawSearchRenderer, /instagram\.com/);
  assert.match(rawSearchRenderer, /u\.protocol!=='https:'/);
  assert.match(rawSearchRenderer, /Original records are retained for audit/);
  assert.match(rawSearchRenderer, /sourceRows\.length-rows\.length/);
});
