import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeProviderDiagnostics } from "./provider-diagnostics-policy.js";
test("keeps bounded provider counters and drops raw engine errors", () => {
 const out=sanitizeProviderDiagnostics({searxngStats:{requestCount:4,unresponsiveEngines:["startpage: secret token","bad engine name: blocked"],engineCounts:{bing:3,"bad key":9}},queryDiagnostics:[]});
 assert.equal(out.searxng.requestCount,4); assert.deepEqual(out.searxng.engineCounts,{bing:3}); assert.deepEqual(out.searxng.unresponsiveEngines,["startpage"]); assert.equal(JSON.stringify(out).includes("secret"),false);
});
test("strips query text, errors, URLs and unexpected query metadata", () => {
 const out=sanitizeProviderDiagnostics({queryDiagnostics:[{provider:"bluesky_public_search",status:"failed",returned:0,query:"buyer search",error:"token=secret",url:"https://private.example"}]});
 assert.equal("query" in out.queries[0],false); assert.equal("error" in out.queries[0],false); assert.equal("url" in out.queries[0],false); assert.doesNotMatch(JSON.stringify(out),/buyer search|secret|private\\.example/);
});
test("bounds counters, provider names, query list and invalid statuses", () => {
 const out=sanitizeProviderDiagnostics({searxngStats:{requestCount:999999999},queryDiagnostics:[{provider:"https://evil",status:"failed;bad",returned:-3},...Array.from({length:105},()=>({provider:"ok_provider",status:"success",returned:1}))]});
 assert.equal(out.searxng.requestCount,10000); assert.equal(out.queries.length,100); assert.equal(out.queries[0].provider,"unknown"); assert.equal(out.queries[0].status,"unknown"); assert.equal(out.queries[0].returned,0);
});

test("retains per-query funnel counters without query text or raw provider metadata", () => {
 const out=sanitizeProviderDiagnostics({queryDiagnostics:[{
  provider:"bluesky_public_search",query_index:4,returned:18,
  approvedPublicPosts:7,freshPublicPosts:5,qualifiedBuyerPosts:3,
  localityMatchedQualifiedBuyerPosts:2,status:"success",
  query:"private search phrase",error:"access token",url:"https://private.example"
 }]});
 assert.deepEqual(out.queries[0],{
  provider:"bluesky_public_search",query_index:4,returned:18,
  approved_public_posts:7,fresh_public_posts:5,qualified_buyer_posts:3,
  locality_matched_qualified_buyer_posts:2,status:"success"
 });
 assert.doesNotMatch(JSON.stringify(out),/private search phrase|access token|private\.example/);
});
