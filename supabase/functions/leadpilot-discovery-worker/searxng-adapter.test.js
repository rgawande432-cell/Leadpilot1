import test from "node:test";
import assert from "node:assert/strict";
import { resolvePublishedDate, searchSearxngRawResults, searchSearxngCustomerPosts } from "./searxng-adapter.js";

const base = "https://search.example.org/search";
const token = "test-token";
const valid = () => new Response(JSON.stringify({ results: [] }), { status: 200, headers: { "content-type": "application/json" } });
const call = (response, stats = {}) => searchSearxngRawResults("Pune looking for contractor", base, token, async () => response, stats);

test("accepts valid JSON response", async () => assert.deepEqual(await call(valid()), []));
test("rejects HTML content type", async () => assert.rejects(() => call(new Response("{}", { headers: { "content-type": "text/html" } })), /content type/));
test("rejects missing content type", async () => assert.rejects(() => call(new Response("{}")), /content type/));
test("accepts application/json charset", async () => { await call(new Response('{"results":[]}', { headers: { "content-type": "application/json; charset=utf-8" } })); });
test("accepts vendor +json content type", async () => { await call(new Response('{"results":[]}', { headers: { "content-type": "application/vnd.search+json" } })); });
test("rejects declared body above 1 MiB", async () => { const s = {}; await assert.rejects(() => call(new Response("{}", { headers: { "content-type": "application/json", "content-length": "1048577" } }), s), /1 MiB/); assert.equal(s.oversizedResponseCount, 1); });
test("accepts declared body at 1 MiB boundary", async () => { await call(new Response('{"results":[]}', { headers: { "content-type": "application/json", "content-length": "1048576" } })); });
test("rejects streamed body above 1 MiB", async () => { const stream = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(1048577)); c.close(); } }); const s = {}; await assert.rejects(() => call(new Response(stream, { headers: { "content-type": "application/json" } }), s), /1 MiB/); assert.equal(s.oversizedResponseCount, 1); });
test("rejects malformed JSON", async () => assert.rejects(() => call(new Response("{", { headers: { "content-type": "application/json" } })), /invalid JSON/));
test("increments malformed JSON diagnostic", async () => { const s = {}; await assert.rejects(() => call(new Response("{", { headers: { "content-type": "application/json" } }), s)); assert.equal(s.malformedResponseCount, 1); });
test("rejects missing response body", async () => { const response = { ok: true, status: 200, headers: new Headers({ "content-type": "application/json" }), body: null }; await assert.rejects(() => call(response), /body is unavailable/); });
test("rejects non-success HTTP before parsing", async () => await assert.rejects(() => call(new Response("denied", { status: 503, headers: { "content-type": "text/plain" } })), /HTTP 503/));
test("rejects response without results array", async () => await assert.rejects(() => call(new Response('{"items":[]}', { headers: { "content-type": "application/json" } })), /missing results/));
test("rejects blank access token before fetch", async () => { let invoked = false; await assert.rejects(() => searchSearxngRawResults("Pune contractor", base, " ", async () => { invoked = true; return valid(); }), /ACCESS_TOKEN missing/); assert.equal(invoked, false); });
test("rejects blank query before fetch", async () => { let invoked = false; await assert.rejects(() => searchSearxngRawResults(" ", base, token, async () => { invoked = true; return valid(); }), /query is required/); assert.equal(invoked, false); });
test("rejects HTTP provider endpoint before fetch", async () => { let invoked = false; await assert.rejects(() => searchSearxngRawResults("Pune contractor", "http://search.example.org", token, async () => { invoked = true; return valid(); }), /HTTPS/); assert.equal(invoked, false); });
test("rejects URL credentials before fetch", async () => { let invoked = false; await assert.rejects(() => searchSearxngRawResults("Pune contractor", "https://user:pass@search.example.org", token, async () => { invoked = true; return valid(); }), /HTTPS/); assert.equal(invoked, false); });
test("does not expose token in errors", async () => { const secret = "secret-token-value"; let message = ""; try { await searchSearxngRawResults("Pune contractor", base, secret, async () => { throw new Error("network failed"); }); } catch (e) { message = String(e); } assert.equal(message.includes(secret), false); });
test("records request count on HTTP response", async () => { const s = {}; await assert.rejects(() => call(new Response("x", { status: 502, headers: { "content-type": "text/plain" } }), s)); assert.equal(s.requestCount, 2); assert.equal(s.lastHttpStatus, 502); assert.equal(s.retryCount, 1); });
test("does not count rejected content type as success", async () => { const s = {}; await assert.rejects(() => call(new Response("{}", { headers: { "content-type": "text/plain" } }), s)); assert.equal(s.successfulResponseCount || 0, 0); });
test("keeps successful empty-result counter", async () => { const s = {}; await call(valid(), s); assert.equal(s.successfulResponseCount, 1); assert.equal(s.emptyResponseCount, 1); });


test("uses only enabled SearXNG engines after Yahoo was disabled", async () => {
  let requestedUrl;
  await searchSearxngRawResults("Pune looking for contractor", base, token, async (url) => {
    requestedUrl = new URL(url);
    return valid();
  });
  assert.equal(requestedUrl.searchParams.get("engines"), "bing,startpage");
});

test("accepts alternate provider publication-date fields and skips blank or invalid values", () => {
  assert.equal(resolvePublishedDate({ date: "", publishedDate: "not-a-date", published_at: "2026-12-17T12:00:00.000Z" }, "https://linkedin.com/posts/example"), "2026-12-17T12:00:00.000Z");
  assert.equal(resolvePublishedDate({ publishedDate: "not-a-date", published_at: "" }, "https://linkedin.com/posts/example"), "");
});

test("derives an X publication date from its post snowflake when provider date is absent", () => {
  assert.equal(resolvePublishedDate({}, "https://x.com/aaaashniiii/status/2111176341735555137"), "2026-10-16T19:23:58.286Z");
});

test("rejects results from a different host than the query site restriction", async () => {
  const stats = {};
  const response = new Response(JSON.stringify({ results: [{
    url: "https://x.com/example/status/2111176341735555137",
    title: "Pune construction services",
    content: "Pune construction services buyer request"
  }] }), { status: 200, headers: { "content-type": "application/json" } });
  const results = await searchSearxngRawResults(
    "Pune construction services site:bsky.app/profile",
    base, token, async () => response, stats
  );
  assert.deepEqual(results, []);
  assert.equal(stats.rejectedIrrelevantCount, 1);
});

test("accepts a public post matching the query site host and path", async () => {
  const response = new Response(JSON.stringify({ results: [{
    url: "https://bsky.app/profile/example.bsky.social/post/abc123",
    title: "Pune construction services",
    content: "Pune construction services buyer request"
  }] }), { status: 200, headers: { "content-type": "application/json" } });
  const results = await searchSearxngRawResults(
    "Pune construction services site:bsky.app/profile",
    base, token, async () => response
  );
  assert.equal(results.length, 1);
  assert.equal(results[0].domain, "bsky.app");
});


test("reports zero-result approved engines explicitly on an empty successful response", async () => {
  const stats = {};
  await call(valid(), stats);
  assert.deepEqual(stats.engineCounts, { bing: 0, startpage: 0 });
});
test("reports Bing results and an explicit zero for Startpage", async () => {
  const stats = {};
  const response = new Response(JSON.stringify({ results: [{ engine: "bing", url: "https://example.org/article", title: "Pune contractor", content: "Pune contractor service" }] }), { status: 200, headers: { "content-type": "application/json" } });
  await call(response, stats);
  assert.deepEqual(stats.engineCounts, { bing: 1, startpage: 0 });
});
test("SearXNG leaves time-range filtering to the strict local publication-date policy",async()=>{
 let requestedUrl="";
 await searchSearxngRawResults("Pune looking for contractor",base,token,async(url)=>{requestedUrl=String(url);return valid();});
 assert.equal(new URL(requestedUrl).searchParams.get("time_range"),null);
});


test("customer-post search retains safe non-post results for research-only persistence", async () => {
  const stats = {};
  const response = new Response(JSON.stringify({ results: [
    { url: "https://example.org/construction-guide", title: "Pune construction material guide", content: "Pune construction material guide and buyer information" },
    { url: "https://bsky.app/profile/buyer.bsky.social/post/abc123", title: "Pune cement needed", content: "Looking to buy cement in Pune" }
  ] }), { status: 200, headers: { "content-type": "application/json" } });
  const posts = await searchSearxngCustomerPosts("Pune cement needed", base, token, async () => response, stats);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, "https://bsky.app/profile/buyer.bsky.social/post/abc123");
  assert.equal(stats.rawResultCount, 2);
  assert.equal(stats.rawResearchResults.length, 2);
  assert.equal(stats.rawResearchResults[0].url, "https://example.org/construction-guide");
  assert.equal(stats.rawResearchResults[0].provider, "searxng_self_hosted");
});

test("research-only capture excludes unsafe URLs and does not weaken public-post filtering", async () => {
  const stats = {};
  const response = new Response(JSON.stringify({ results: [
    { url: "http://example.org/insecure", title: "Pune cement buyer" },
    { url: "https://example.org/article", title: "Pune cement buyer" },
    { url: "https://bsky.app/profile/buyer.bsky.social/post/abc123", title: "Pune cement buyer", content: "Looking to buy cement in Pune" }
  ] }), { status: 200, headers: { "content-type": "application/json" } });
  const posts = await searchSearxngCustomerPosts("Pune cement buyer", base, token, async () => response, stats);
  assert.equal(posts.length, 1);
  assert.deepEqual(stats.rawResearchResults.map((item) => item.url), [
    "https://example.org/article",
    "https://bsky.app/profile/buyer.bsky.social/post/abc123"
  ]);
});
