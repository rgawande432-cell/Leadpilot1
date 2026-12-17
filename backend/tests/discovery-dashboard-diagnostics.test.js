import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

test("scan queue loads persisted discovery job metadata for owner diagnostics", () => {
  assert.match(html, /from\('ai_discovery_jobs'\)\.select\([^)]*metadata/);
});

test("scan queue renders qualification rejection counts as a separate expandable detail", () => {
  assert.match(html, /qualification_rejection_reasons/);
  assert.match(html, /Why posts were rejected/);
  assert.match(html, /details class="small"/);
});

test("scan diagnostics keep research, public posts, pending signals and prospects distinct", () => {
  for (const field of ["provider_results_returned", "raw_search_results_saved", "approved_public_post_urls", "pending_search_candidates", "prospects_created"]) {
    assert.ok(html.includes(field), field);
  }
});


test("scan queue exposes per-query provider counts and failures", () => {
  assert.match(html, /search_query_diagnostics/);
  assert.match(html, /Search queries:/);
  assert.match(html, /q\.returned/);
  assert.doesNotMatch(html, /q\.query\|\|\x27\x27|\(q\.error\?/);
});


test("scan history renders safe stage-level rejection breakdown", () => { assert.match(html, /rejection_stages/); assert.match(html, /Search and rejection breakdown/); assert.match(html, /qualification_reasons/); assert.match(html, /stageDiagnostics/); });


test("scan history renders provider reliability and result-yield diagnostics", () => { assert.match(html, /Provider reliability and yield/); assert.match(html, /providerStats/); assert.match(html, /adapterStats\.requestCount/); assert.match(html, /p\.attempted/); assert.match(html, /p\.empty/); });


test("per-query diagnostics UI renders only provider, count and status, never query text or raw errors", () => { assert.match(html, /q\.provider/); assert.match(html, /q\.returned/); assert.match(html, /q\.status/); assert.doesNotMatch(html, /q\.query\|\|\x27\x27|\(q\.error\?/); });
