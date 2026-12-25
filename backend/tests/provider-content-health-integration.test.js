import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url), "utf8");

test("discovery worker imports the separate provider content-yield policy", () => {
  assert.match(worker, /import \{ evaluateProviderContentHealth \} from "\.\/provider-content-health-policy\.js"/);
});

test("provider content health uses raw SearXNG results, approved posts and fresh buyer posts separately", () => {
  assert.match(worker, /const providerYieldBySource=summarizeProviderCandidateYield\(/);
  assert.match(worker, /items:candidateDedupe\.items/);
  assert.match(worker, /searxng_self_hosted:Number\(searxngStats\.rawResultCount\|\|0\)/);
  assert.match(worker, /const providerYieldStats=\(providerKey:string\)=>providerYieldBySource\[providerKey\]/);
  assert.match(worker, /freshPublicPostCount/);
  assert.match(worker, /qualifiedBuyerPostCount/);
  assert.match(worker, /localityMatchedQualifiedBuyerPosts/);
  assert.match(worker, /summarizeProviderQueryYield\(/);
  assert.match(worker, /approvedPublicPosts/);
});

test("provider source status is based on buyer-post yield rather than successful HTTP requests alone", () => {
  assert.match(worker, /const searxngSourceStatus=searxngContentHealth\.status/);
  assert.match(worker, /const blueskySourceStatus=blueskyContentHealth\.status/);
  assert.match(worker, /const tavilySourceStatus=tavilyContentHealth\.status/);
  assert.match(worker, /Transport success is not counted as buyer-post yield/);
});

test("run report exposes provider content health without changing qualification or CRM gates", () => {
  assert.match(worker, /searxng_content_health:searxngContentHealth/);
  assert.match(worker, /bluesky_content_health:blueskyContentHealth/);
  assert.match(worker, /isPublicCustomerPostUrl/);
  assert.match(worker, /qualificationRejectionCounts/);
  assert.match(worker, /classification:"research_unqualified"/);
  assert.match(worker, /leads_created:0/);
});

test("query-level diagnostics are emitted for every active customer-post provider", () => {
  assert.match(worker, /provider:"searxng_self_hosted",query_index:queryIndex,query,returned:results\.length,\.\.\.queryYield/);
  assert.match(worker, /provider:"bluesky_public_search",query_index:queryIndex,query,returned:results\.length,\.\.\.queryYield/);
  assert.match(worker, /provider:"tavily_search",query_index:0,query:queries\[0\],returned:results\.length,\.\.\.queryYield/);
});

test("locality yield counters use the strict owner-review source location evidence helper", () => {
  assert.match(worker, /const classifyBuyerYield=\(item:any\)=>/);
  assert.match(worker, /matchSourceLocationEvidence\(\[item\.title,item\.description\]\.filter\(Boolean\)\.join\(" "\),configuredServiceAreas/);
  assert.match(worker, /areaMatch:configuredServiceAreas\.length>0&&location\.matched===true/);
});
