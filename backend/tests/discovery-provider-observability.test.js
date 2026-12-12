import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url), "utf8");

test("discovery reports distinguish provider results from approved public-post URLs", () => {
  assert.match(worker, /provider_results_returned:all\.length/);
  assert.match(worker, /approved_public_post_urls:unique\.size/);
  assert.match(worker, /rejected_non_post_results:Math\.max\(0,all\.length-unique\.size\)/);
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
 assert.ok(worker.includes("searxng_search_diagnostics:searxngStats"));
 assert.ok(worker.includes("canonicalizePublicPostUrl(item.url)"));
});
test("SearXNG and Bluesky are searched independently when both are approved",()=>{
 assert.ok(worker.includes("if(searxngApproved)"));
 assert.ok(worker.includes("if(blueskyApproved)"));
 assert.ok(!worker.includes('else if(provider==="bluesky_customer_posts")'));
});
test("provider failure is reported only when every available provider attempt fails",()=>{
 assert.ok(worker.includes("allAttemptedSourcesFailed(attemptedProviders)"));
});

test("Bluesky tries the alternate public endpoint when the primary returns an empty result set",()=>{
 const empty=worker.indexOf('if(data.posts.length===0){validEmptyResponse=true;continue;}');
 const hosts=worker.indexOf('const hosts=["https://public.api.bsky.app","https://api.bsky.app"]');
 const healthyEmpty=worker.indexOf('if(validEmptyResponse&&errors.length===0)return [];');
 assert.ok(hosts>=0&&empty>hosts,"empty primary response must continue to the alternate endpoint");
 assert.ok(healthyEmpty>empty,"valid empty responses must not be recorded as provider failures");
 assert.ok(worker.includes('if(validEmptyResponse&&errors.length===0)return [];'),"empty results are healthy only when every attempted endpoint responded successfully");
});
 
test("Bluesky lead freshness uses the original post creation timestamp, not index time",()=>{
 assert.match(worker,/date:post\.record\?\.createdAt\|\|""/);
 assert.doesNotMatch(worker,/date:post\.indexedAt\|\|post\.record\?\.createdAt/);
});


test("source-health persistence failures are surfaced in discovery job diagnostics instead of silently swallowed",()=>{
 assert.ok(worker.includes('return saved.error?sourceKey+": health state could not be saved":null;'));
 assert.ok(worker.includes('if(previous.error)return sourceKey+": previous health state could not be read";'));
 assert.ok(worker.includes('catch{return sourceKey+": health persistence operation threw";}'));
 assert.ok(worker.includes('sourceHealthPersistenceErrors:string[]=[]'));
 assert.ok(worker.includes('for(const result of await Promise.all(healthWrites))if(result)sourceHealthPersistenceErrors.push(result)'));
 assert.ok(worker.includes('source_health_persistence_error_count:sourceHealthPersistenceErrors.length'));
});
