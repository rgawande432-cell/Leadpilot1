import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const settings = readFileSync(
  new URL("../../searxng-gateway/settings.yml", import.meta.url),
  "utf8",
);

test("SearXNG keeps only approved reliable general search engines and strict Safe Search", () => {
  assert.match(settings, /keep_only:\s*\n\s*- bing\s*\n\s*- startpage/);
  assert.doesNotMatch(settings, /keep_only:[\s\S]*?- yahoo\b/);
  assert.doesNotMatch(settings, /^\s*- name:\s*yahoo\s*$/m);
  assert.match(settings, /safe_search:\s*2/);
  assert.doesNotMatch(settings, /^\s*-\s*(?:brave|qwant|wikidata|google|duckduckgo)\s*$/m);
});
