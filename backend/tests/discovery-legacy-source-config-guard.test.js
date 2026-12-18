import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const start = html.indexOf("async function activationSetup()");
const end = html.indexOf("const reportTools=", start);
assert.notEqual(start, -1, "discovery activation UI must exist");
assert.notEqual(end, -1, "discovery activation UI boundary must exist");
const activation = html.slice(start, end);

test("legacy news source keys are detected from string selections", () => {
  assert.match(activation, /typeof source==='string'\?source:source\?\.source_key\|\|source\?\.key/);
  assert.match(activation, /\['google_news_rss','bing_news_rss','gdelt_free_news_search'\]/);
});

test("legacy news source keys are detected from object selections", () => {
  assert.match(activation, /source\?\.source_key\|\|source\?\.key/);
});

test("legacy selections are explicitly described as ignored, not active providers", () => {
  assert.match(activation, /Legacy news\/RSS source selections are ignored by the customer-only policy/);
  assert.match(activation, /only fresh public customer posts from approved providers can qualify/);
});

test("saved discovery plan states news sources are never buyer leads", () => {
  assert.match(activation, /Legacy Google News\/Bing News\/GDELT selections are ignored by the customer-only worker policy/);
  assert.match(activation, /News\/RSS results are never buyer leads/);
});

test("activation UI names actual customer-post providers rather than configured legacy sources", () => {
  assert.match(activation, /connected SearXNG gateway and Bluesky when available/);
  assert.doesNotMatch(activation, /Google News RSS fallback is enabled/);
});
