import test from "node:test";
import assert from "node:assert/strict";
import { searchSearxngRawResults, resolvePublishedDate } from "./searxng-adapter.js";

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

test("normalizes explicit top-level publication date fields", () => {
  const expected = "2026-12-17T10:30:00.000Z";
  for (const field of ["publishedDate", "published_date", "published_at", "date"]) {
    assert.equal(resolvePublishedDate({ [field]: "2026-12-17T10:30:00Z" }, "https://example.com/post"), expected);
  }
});
test("accepts explicit nested publication metadata fields", () => {
  const expected = "2026-12-17T10:30:00.000Z";
  for (const field of ["publishedDate", "published_date", "published_at", "date"]) {
    assert.equal(resolvePublishedDate({ metadata: { [field]: "2026-12-17T10:30:00Z" } }, "https://example.com/post"), expected);
  }
});
test("preserves invalid explicit date for strict freshness rejection", () => {
  assert.equal(resolvePublishedDate({ publishedDate: "not-a-real-date", date: "2026-12-17" }, "https://example.com/post"), "not-a-real-date");
});
test("never substitutes crawl or response timestamps", () => {
  assert.equal(resolvePublishedDate({ created_at: "2026-12-17T10:30:00Z", timestamp: 1797503400 }, "https://example.com/post"), "");
});
test("derives publication date only from valid X post snowflake URLs", () => {
  const actual = resolvePublishedDate({}, "https://x.com/user/status/1999123456789012345");
  assert.ok(actual && Number.isFinite(Date.parse(actual)));
  assert.equal(resolvePublishedDate({}, "https://example.com/status/1999123456789012345"), "");
});
