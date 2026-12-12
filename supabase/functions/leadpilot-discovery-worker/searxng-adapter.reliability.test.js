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
