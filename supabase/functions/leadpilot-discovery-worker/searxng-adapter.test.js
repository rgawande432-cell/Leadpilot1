import test from "node:test";
import assert from "node:assert/strict";
import { searchSearxngRawResults } from "./searxng-adapter.js";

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

test("keeps raw diagnostics but marks results that violate site/inurl targeting", async () => {
  const response = new Response(JSON.stringify({ results: [
    { title: "Need a contractor in Pune", url: "https://x.com/builder_agency", content: "Need a contractor in Pune. Please share a quotation." },
    { title: "Need a contractor in Pune", url: "https://x.com/customer/status/123", content: "Need a contractor in Pune. Please share a quotation." },
  ] }), { status: 200, headers: { "content-type": "application/json" } });
  const stats = {};
  const rows = await searchSearxngRawResults("Pune need contractor site:x.com inurl:status", base, token, async () => response, stats);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].url.includes("/status/"), true);
  assert.equal(stats.rejectedQueryTargetCount, 1);
});


const offTargetCases = [
  ["Pune need a contractor site:x.com inurl:status","https://linkedin.com/posts/a"],
  ["Pune need a contractor site:x.com inurl:status","https://x.com/customer/profile"],
  ["Pune need a contractor site:linkedin.com/posts","https://x.com/customer/status/123"],
  ["Pune need a contractor site:linkedin.com/posts","https://linkedin.com/in/buyer"],
  ["Pune need a contractor site:quora.com","https://x.com/customer/status/123"],
  ["Pune need a contractor site:bsky.app/profile inurl:post","https://bsky.app/profile/buyer"],
  ["Pune need a contractor site:bsky.app/profile/buyer","https://bsky.app/profile/other/post/abc"],
  ["Pune need a contractor site:quora.com/questions","https://quora.com/profile/buyer"],
  ["Pune need a contractor site:linkedin.com/posts","https://linkedin.com/feed/update/urn:li:activity:123"],
  ["Pune need a contractor site:x.com inurl:status","https://twitter.com/customer/status/123"],
  ["Pune need a contractor site:quora.com/questions","https://business.quora.com/question/buyer"],
  ["Pune need a contractor site:linkedin.com/posts","https://evil-linkedin.com/posts/buyer"],
  ["Pune need a contractor site:x.com inurl:status","https://notx.com/customer/status/123"],
  ["Pune need a contractor site:bsky.app/profile inurl:post","https://x.com/customer/status/123"],
  ["Pune need a contractor site:linkedin.com/posts","https://linkedin.com/posts-extra/buyer"],
  ["Pune need a contractor site:x.com inurl:status","https://x.com/customer/status-old/123"],
  ["Pune need a contractor site:quora.com/questions","https://quora.com/topic/home-services"],
  ["Pune need a contractor site:bsky.app/profile/buyer","https://bsky.app/profile/other/post/abc"],
  ["Pune need a contractor site:linkedin.com/posts","https://linkedin.com/company/vendor"],
  ["Pune need a contractor site:x.com inurl:status","https://x.com/customer"],
];

for (const [query, url] of offTargetCases) {
  test(`rejects off-target raw result: ${query} -> ${url}`, async () => {
    const response = new Response(JSON.stringify({ results: [
      { title: "Need a contractor in Pune", url, content: "Need a contractor in Pune. Please share a quotation." }
    ] }), { status: 200, headers: { "content-type": "application/json" } });
    const stats = {};
    const rows = await searchSearxngRawResults(query, base, token, async () => response, stats);
    assert.equal(rows.length, 0);
    assert.equal(stats.rejectedQueryTargetCount, 1);
  });
}
