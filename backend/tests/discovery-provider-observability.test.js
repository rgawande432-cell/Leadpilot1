import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url), "utf8");

test("discovery reports distinguish provider results from approved public-post URLs", () => {
  assert.match(worker, /provider_results_returned:all\.length/);
  assert.match(worker, /approved_public_post_urls:candidateDedupe\.items\.length/);
  assert.match(worker, /rejected_non_post_results:Math\.max\(0,all\.length-candidateDedupe\.items\.length\)/);
});

test("non-post search results are explained without being promoted to prospects", () => {
  assert.match(worker, /Search providers returned \$\{all\.length\} result\(s\), but none matched the approved public-post URL policy/);
  assert.match(worker, /No raw result was promoted to a prospect or lead/);
});

test("free-first worker never enables paid Tavily as a discovery provider", () => {
  assert.match(worker, /\.in\("source_key",\["searxng_self_hosted","bluesky_public_search"\]\)/);
  assert.match(worker, /const tavilyApproved=false/);
  assert.match(worker, /const provider(?:: string)?=searxngApproved\?"searxng_customer_posts":blueskyApproved\?"bluesky_customer_posts":"none"/);
});


test("worker authenticates before retrieving provider credentials from Vault", () => {
  const auth = worker.indexOf("verify_leadpilot_discovery_worker_token");
  const vault = worker.indexOf("get_urbanleads_searxng_api_key");
  assert.ok(auth >= 0 && vault > auth, "token verification must happen before Vault secret retrieval");
});

test("SearXNG searches broadly while the strict URL allowlist still gates candidates",()=>{
 assert.ok(worker.includes("searchSearxngRawResults(query,searxngEndpoint,searxngApiKey,fetch,searxngStats)"));
 assert.ok(worker.includes("classification:\"research_unqualified\""));
 assert.ok(worker.includes("raw_search_results_saved:rawSearchSaved"));
 assert.ok(worker.includes("searxng_search_diagnostics:safeDiagnostics.searxng"));
 assert.ok(worker.includes("search_query_diagnostics:safeDiagnostics.queries"));
 assert.ok(worker.includes("deduplicatePublicPostCandidates(all)"));
});
test("SearXNG and Bluesky are searched independently when both are approved",()=>{
 assert.ok(worker.includes("if(searxngApproved)"));
 assert.ok(worker.includes("if(blueskyApproved)"));
 assert.ok(!worker.includes('else if(provider==="bluesky_customer_posts")'));
});
test("provider failure is reported only when every available provider attempt fails",()=>{
 assert.ok(worker.includes("attemptedProviderSuccesses.every((count)=>count===0)"));
});

test("Bluesky lead freshness uses the original post creation timestamp, not index time",()=>{
 assert.match(worker,/date:post\.record\?\.createdAt\|\|""/);
 assert.doesNotMatch(worker,/date:post\.indexedAt\|\|post\.record\?\.createdAt/);
});

import { sanitizeProviderDiagnostics } from "../../supabase/functions/leadpilot-discovery-worker/provider-diagnostics-policy.js";

test("worker persists sanitized provider diagnostics rather than raw adapter or error payloads", () => {
  assert.match(worker, /sanitizeProviderDiagnostics\(\{searxngStats,queryDiagnostics\}\)/);
  assert.match(worker, /searxng_search_diagnostics:safeDiagnostics\.searxng/);
  assert.match(worker, /search_query_diagnostics:safeDiagnostics\.queries/);
  const safe = sanitizeProviderDiagnostics({
    searxngStats: { requestCount: 3, unresponsiveEngines: ["bing: token=secret"], engineCounts: { bing: 2 } },
    queryDiagnostics: [{ provider: "bluesky_public_search", returned: 0, status: "failed", query: "need supplier", error: "token=secret", url: "https://private.example" }]
  });
  assert.equal(safe.searxng.requestCount, 3);
  assert.equal(safe.queries[0].provider, "bluesky_public_search");
  assert.equal("error" in safe.queries[0], false);
  assert.equal("url" in safe.queries[0], false);
  assert.doesNotMatch(JSON.stringify(safe), /secret|private\.example/);
});
