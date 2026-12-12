import test from "node:test";
import assert from "node:assert/strict";
import { summarizeSourceDates } from "../../supabase/functions/leadpilot-discovery-worker/source-date-diagnostics.js";

const now = Date.parse("2026-12-07T00:00:00.000Z");

test("source date diagnostics distinguish fresh, missing, invalid, future and stale dates", () => {
  const result = summarizeSourceDates([
    { provider: "bluesky_public_search", date: "2026-12-06T23:00:00.000Z" },
    { provider: "searxng_self_hosted", date: "" },
    { provider: "searxng_self_hosted", date: "not-a-date" },
    { provider: "bluesky_public_search", date: "2026-12-07T01:00:00.000Z" },
    { provider: "searxng_self_hosted", date: "2026-11-01T00:00:00.000Z" }
  ], now);
  assert.deepEqual(
    { total: result.total, fresh: result.fresh, missing: result.missing, invalid: result.invalid, future: result.future, stale: result.stale },
    { total: 5, fresh: 1, missing: 1, invalid: 1, future: 1, stale: 1 }
  );
});

test("source date diagnostics preserve provider-level counts", () => {
  const result = summarizeSourceDates([
    { provider: "searxng_self_hosted", date: "" },
    { provider: "searxng_self_hosted", date: "" },
    { provider: "bluesky_public_search", date: "2026-12-06T23:00:00.000Z" }
  ], now);
  assert.equal(result.by_provider.searxng_self_hosted.missing, 2);
  assert.equal(result.by_provider.bluesky_public_search.fresh, 1);
});

test("empty or malformed input returns zeroed diagnostics", () => {
  assert.deepEqual(summarizeSourceDates(null, now), {
    total: 0, fresh: 0, missing: 0, invalid: 0, future: 0, stale: 0, by_provider: {}
  });
});


test("provider names cannot corrupt diagnostics object properties", () => {
  const result = summarizeSourceDates([
    { provider: "__proto__", date: "" },
    { provider: "constructor", date: "not-a-date" },
    { provider: "toString", date: "2026-12-06T23:00:00.000Z" },
    { provider: "searxng_self_hosted", date: "2026-12-06T23:00:00.000Z" }
  ], now);
  assert.equal(result.total, 4);
  assert.equal(Object.hasOwn(result.by_provider, "__proto__"), true);
  assert.equal(result.by_provider["__proto__"].missing, 1);
  assert.equal(result.by_provider.constructor.invalid, 1);
  assert.equal(result.by_provider.toString.fresh, 1);
  assert.deepEqual(Object.keys(result.by_provider), ["__proto__", "constructor", "searxng_self_hosted", "toString"]);
});

test("provider labels are normalized and bounded", () => {
  const result = summarizeSourceDates([{ provider: "  " + "x".repeat(100), date: "" }], now);
  assert.equal(Object.keys(result.by_provider)[0], "x".repeat(80));
});
