import test from "node:test";
import assert from "node:assert/strict";
import { searchSearxngRawResults } from "./searxng-adapter.js";

const base = "https://search.example.test";
const token = "test-token";
const query = "Pune builder quotation";

function response(status, body) {
  const payload = body instanceof Error ? "{" : JSON.stringify(body);
  return new Response(payload, {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

test("records successful non-empty provider response and latency", async () => {
  const stats = {};
  const fetchImpl = async () => response(200, { results: [{
    url: "https://example.com/article",
    title: "Pune builder quotation information",
    content: "Pune builder quotation details for a local project",
  }] });
  await searchSearxngRawResults(query, base, token, fetchImpl, stats);
  assert.equal(stats.requestCount, 1);
  assert.equal(stats.successfulResponseCount, 1);
  assert.equal(stats.failedResponseCount || 0, 0);
  assert.ok(stats.totalLatencyMs >= 0);
  assert.ok(stats.lastSuccessAt);
});

test("distinguishes healthy empty result from provider failure", async () => {
  const stats = {};
  const fetchImpl = async () => response(200, { results: [] });
  const results = await searchSearxngRawResults(query, base, token, fetchImpl, stats);
  assert.deepEqual(results, []);
  assert.equal(stats.successfulResponseCount, 1);
  assert.equal(stats.emptyResponseCount, 1);
  assert.equal(stats.failedResponseCount || 0, 0);
});

test("records malformed provider payload separately", async () => {
  const stats = {};
  const fetchImpl = async () => response(200, { unexpected: [] });
  await assert.rejects(() => searchSearxngRawResults(query, base, token, fetchImpl, stats), /missing results/);
  assert.equal(stats.malformedResponseCount, 1);
  assert.equal(stats.failedResponseCount, 1);
});

test("records transient HTTP provider failures separately", async () => {
  const stats = {};
  const fetchImpl = async () => response(503, {});
  await assert.rejects(() => searchSearxngRawResults(query, base, token, fetchImpl, stats), /HTTP 503/);
  assert.equal(stats.failedResponseCount, 1);
  assert.equal(stats.transientHttpFailureCount, 1);
  assert.equal(stats.successfulResponseCount || 0, 0);
});

test("disables automatic redirects to prevent redirect-based SSRF", async () => {
 let options;
 const fetchImpl = async (_url, init) => { options=init; return response(200,{results:[]}); };
 await searchSearxngRawResults(query,base,token,fetchImpl);
 assert.equal(options.redirect,"error");
});
test("disables cached provider responses", async () => {
 let options;
 const fetchImpl = async (_url, init) => { options=init; return response(200,{results:[]}); };
 await searchSearxngRawResults(query,base,token,fetchImpl);
 assert.equal(options.cache,"no-store");
});
test("does not follow redirect responses returned by the fetch adapter", async () => {
 const fetchImpl = async (_url, init) => { assert.equal(init.redirect,"error"); return response(302,{}); };
 await assert.rejects(()=>searchSearxngRawResults(query,base,token,fetchImpl),/HTTP 302/);
});
test("keeps authorization header on the single approved endpoint request", async () => {
 let options;
 const fetchImpl = async (_url, init) => { options=init; return response(200,{results:[]}); };
 await searchSearxngRawResults(query,base,token,fetchImpl);
 assert.equal(options.headers.Authorization,"Bearer "+token);
});
test("does not send browser cookies to provider", async () => {
 let options;
 const fetchImpl = async (_url, init) => { options=init; return response(200,{results:[]}); };
 await searchSearxngRawResults(query,base,token,fetchImpl);
 assert.equal(Object.keys(options.headers).some((key)=>key.toLowerCase()==="cookie"),false);
});
test("uses GET for the search request", async () => { let options; await searchSearxngRawResults(query,base,token,async(_u,i)=>(options=i,response(200,{results:[]}))); assert.equal(options.method,"GET"); });
test("requests JSON explicitly", async () => { let options; await searchSearxngRawResults(query,base,token,async(_u,i)=>(options=i,response(200,{results:[]}))); assert.equal(options.headers.Accept,"application/json"); });
test("sends the UrbanLeads user agent", async () => { let options; await searchSearxngRawResults(query,base,token,async(_u,i)=>(options=i,response(200,{results:[]}))); assert.match(options.headers["User-Agent"],/UrbanLeadsAI/); });
test("uses only the configured search origin", async () => { let requested; await searchSearxngRawResults(query,base,token,async(u)=>(requested=u,response(200,{results:[]}))); assert.equal(new URL(requested).origin,base); });
test("uses the fixed search path", async () => { let requested; await searchSearxngRawResults(query,base,token,async(u)=>(requested=u,response(200,{results:[]}))); assert.equal(new URL(requested).pathname,"/search"); });
test("sets JSON output format", async () => { let requested; await searchSearxngRawResults(query,base,token,async(u)=>(requested=u,response(200,{results:[]}))); assert.equal(new URL(requested).searchParams.get("format"),"json"); });
test("sets safe search level two", async () => { let requested; await searchSearxngRawResults(query,base,token,async(u)=>(requested=u,response(200,{results:[]}))); assert.equal(new URL(requested).searchParams.get("safesearch"),"2"); });
test("limits provider engine selection to approved engines", async () => { let requested; await searchSearxngRawResults(query,base,token,async(u)=>(requested=u,response(200,{results:[]}))); assert.equal(new URL(requested).searchParams.get("engines"),"bing,startpage,yahoo"); });
test("bounds outgoing query length", async () => { let requested; await searchSearxngRawResults("x".repeat(900),base,token,async(u)=>(requested=u,response(200,{results:[]}))); assert.equal(new URL(requested).searchParams.get("q").length,450); });
test("rejects a missing access token before network request", async () => { let called=false; await assert.rejects(()=>searchSearxngRawResults(query,base,"",async()=>{called=true;return response(200,{results:[]});}),/ACCESS_TOKEN missing/); assert.equal(called,false); });
test("rejects a missing query before network request", async () => { let called=false; await assert.rejects(()=>searchSearxngRawResults("",base,token,async()=>{called=true;return response(200,{results:[]});}),/query is required/); assert.equal(called,false); });
test("rejects an HTTP base URL before network request", async () => { let called=false; await assert.rejects(()=>searchSearxngRawResults(query,"http://search.example.test",token,async()=>{called=true;return response(200,{results:[]});}),/HTTPS/); assert.equal(called,false); });
test("rejects credentials embedded in base URL", async () => { await assert.rejects(()=>searchSearxngRawResults(query,"https://user:pass@search.example.test",token,async()=>response(200,{results:[]})),/HTTPS/); });
test("keeps endpoint query parameters isolated from the configured base path", async () => { let requested; await searchSearxngRawResults(query,"https://search.example.test/custom/path",token,async(u)=>(requested=u,response(200,{results:[]}))); assert.equal(new URL(requested).pathname,"/search"); });
test("records redirect status as a failed provider request", async () => { const stats={}; await assert.rejects(()=>searchSearxngRawResults(query,base,token,async()=>response(307,{}),stats),/HTTP 307/); assert.equal(stats.failedResponseCount,1); });