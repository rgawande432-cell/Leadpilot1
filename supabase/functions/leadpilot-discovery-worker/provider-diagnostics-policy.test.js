import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeProviderDiagnostics } from "./provider-diagnostics-policy.js";
test("keeps bounded provider counters and drops raw engine errors", () => {
 const out=sanitizeProviderDiagnostics({searxngStats:{requestCount:4,unresponsiveEngines:["bing: secret token"],engineCounts:{bing:3,"bad key":9}},queryDiagnostics:[]});
 assert.equal(out.searxng.requestCount,4); assert.deepEqual(out.searxng.engineCounts,{bing:3}); assert.equal(JSON.stringify(out).includes("secret"),false);
});
test("strips query text, errors, URLs and unexpected query metadata", () => {
 const out=sanitizeProviderDiagnostics({queryDiagnostics:[{provider:"bluesky_public_search",status:"failed",returned:0,query:"buyer search",error:"token=secret",url:"https://private.example"}]});
 assert.equal("query" in out.queries[0],false); assert.equal("error" in out.queries[0],false); assert.equal("url" in out.queries[0],false); assert.doesNotMatch(JSON.stringify(out),/buyer search|secret|private\\.example/);
});
test("bounds counters, provider names, query list and invalid statuses", () => {
 const out=sanitizeProviderDiagnostics({searxngStats:{requestCount:999999999},queryDiagnostics:[{provider:"https://evil",status:"failed;bad",returned:-3},...Array.from({length:105},()=>({provider:"ok_provider",status:"success",returned:1}))]});
 assert.equal(out.searxng.requestCount,10000); assert.equal(out.queries.length,100); assert.equal(out.queries[0].provider,"unknown"); assert.equal(out.queries[0].status,"unknown"); assert.equal(out.queries[0].returned,0);
});


test("sanitizes SearXNG domain yield maps and drops malformed host keys", () => {
 const out=sanitizeProviderDiagnostics({searxngStats:{
  publicPostResultCount:4,
  nonPostResearchResultCount:9,
  resultDomainCounts:Object.fromEntries([["linkedin.com",4],["example.org",9],["bad host",100],["https://evil.example",500],["x".repeat(260),2]]),
  publicPostDomainCounts:{"bsky.app":2},
  nonPostResearchDomainCounts:{"example.org":9}
 }});
 assert.equal(out.searxng.publicPostResultCount,4);
 assert.equal(out.searxng.nonPostResearchResultCount,9);
 assert.deepEqual(out.searxng.resultDomainCounts,{"linkedin.com":4,"example.org":9});
 assert.deepEqual(out.searxng.publicPostDomainCounts,{"bsky.app":2});
 assert.deepEqual(out.searxng.nonPostResearchDomainCounts,{"example.org":9});
 assert.equal(JSON.stringify(out).includes("bad host"),false);\n assert.equal(JSON.stringify(out).includes("https://evil.example"),false);
});

test("100-case diagnostic domain matrix is bounded and count-preserving", () => {
 const domains=Array.from({length:100},(_,i)=>"host-"+i+".example");
 const counts=Object.fromEntries(domains.map((domain,i)=>[domain,i+1]));
 const out=sanitizeProviderDiagnostics({searxngStats:{resultDomainCounts:counts}});
 assert.equal(Object.keys(out.searxng.resultDomainCounts).length,30);
 assert.equal(Object.values(out.searxng.resultDomainCounts).reduce((a,b)=>a+b,0),465);
 assert.equal(out.searxng.resultDomainCounts["host-0.example"],1);
 assert.equal(out.searxng.resultDomainCounts["host-29.example"],30);
 assert.equal("host-30.example" in out.searxng.resultDomainCounts,false);
});
