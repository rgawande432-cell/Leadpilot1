import test from "node:test";
import assert from "node:assert/strict";
import { resolvePublishedDate } from "../../supabase/functions/leadpilot-discovery-worker/searxng-adapter.js";
import { summarizeSourceDates } from "../../supabase/functions/leadpilot-discovery-worker/source-date-diagnostics.js";

test("normalizes explicit ISO publication date fields without using crawl timestamps", () => {
  const expected = "2026-12-08T10:30:00.000Z";
  assert.equal(resolvePublishedDate({ publishedDate: expected }, "https://example.org/post"), expected);
  assert.equal(resolvePublishedDate({ published_date: expected }, "https://example.org/post"), expected);
  assert.equal(resolvePublishedDate({ published_at: expected }, "https://example.org/post"), expected);
  assert.equal(resolvePublishedDate({ fetchedAt: expected, last_seen: expected }, "https://example.org/post"), "");
});

test("normalizes Unix seconds and milliseconds from explicit source date fields", () => {
  const expected = Date.parse("2026-12-08T10:30:00.000Z");
  assert.equal(Date.parse(resolvePublishedDate({ timestamp: Math.floor(expected / 1000) }, "https://example.org/post")), expected);
  assert.equal(Date.parse(resolvePublishedDate({ date: expected }, "https://example.org/post")), expected);
  assert.equal(Date.parse(resolvePublishedDate({ createdAt: new Date(expected).toISOString() }, "https://example.org/post")), expected);
});

test("tries the next explicit date field when an earlier provider field is invalid", () => {
  const expected = "2026-12-08T10:30:00.000Z";
  assert.equal(resolvePublishedDate({ publishedDate: "not-a-date", date: expected }, "https://example.org/post"), expected);
});

test("does not infer publication dates from arbitrary page URLs or crawl metadata", () => {
  assert.equal(resolvePublishedDate({ fetchedAt: "2026-12-08T10:30:00.000Z" }, "https://example.org/post"), "");
  assert.equal(resolvePublishedDate({ date: "recently", updatedAt: "2026-12-08T10:30:00.000Z" }, "https://example.org/post"), "");
});

test("source date diagnostics distinguish missing, invalid, future, stale, and fresh values", () => {
  const now = Date.parse("2026-12-09T12:00:00.000Z");
  const summary = summarizeSourceDates([
    { provider: "search", date: "2026-12-08T12:00:00.000Z" },
    { provider: "search", date: "" },
    { provider: "search", date: "not-a-date" },
    { provider: "search", date: "2026-12-10T12:00:00.000Z" },
    { provider: "search", date: "2026-11-01T12:00:00.000Z" },
  ], now);
  assert.deepEqual(
    { total: summary.total, fresh: summary.fresh, missing: summary.missing, invalid: summary.invalid, future: summary.future, stale: summary.stale },
    { total: 5, fresh: 1, missing: 1, invalid: 1, future: 1, stale: 1 },
  );
});
