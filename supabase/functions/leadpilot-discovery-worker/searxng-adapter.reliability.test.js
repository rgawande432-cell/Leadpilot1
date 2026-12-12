import test from "node:test";
import assert from "node:assert/strict";
import { searchSearxngRawResults } from "./searxng-adapter.js";

const base = "https://search.example.test";
const token = "test-token";
const query = "Pune builder quotation";

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body instanceof Error) throw body;
      return body;
    },
  };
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