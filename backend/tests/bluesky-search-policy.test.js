import test from "node:test";
import assert from "node:assert/strict";
import { BLUESKY_FRESHNESS_WINDOW_DAYS, buildBlueskySearchUrl, selectBlueskyQueryMix } from "../../supabase/functions/leadpilot-discovery-worker/bluesky-search-policy.js";

test("Bluesky lookback exactly matches the 21-day qualification freshness window", () => {
  const now = Date.parse("2026-12-22T00:00:00.000Z");
  const url = buildBlueskySearchUrl("Pune looking to buy a flat", now);
  assert.equal(BLUESKY_FRESHNESS_WINDOW_DAYS, 21);
  assert.equal(url.searchParams.get("since"), "2026-12-01T00:00:00.000Z");
  assert.equal(url.searchParams.get("sort"), "latest");
  assert.equal(url.searchParams.get("limit"), "25");
});

test("Bluesky search rejects empty query and invalid injected clock", () => {
  assert.throws(() => buildBlueskySearchUrl("  ", 0), /query is required/);
  assert.throws(() => buildBlueskySearchUrl("buyer", NaN), /clock must be finite/);
});

test("Bluesky query is bounded without altering locality or buyer wording", () => {
  const query = "Pune need a 2BHK flat for family within budget";
  const url = buildBlueskySearchUrl(query, Date.parse("2026-12-22T00:00:00.000Z"));
  assert.equal(url.searchParams.get("q"), query);
  assert.ok(url.toString().startsWith("https://public.api.bsky.app/"));
  assert.ok(!url.searchParams.has("author"));
});


test("Bluesky fallback uses the second approved public AppView host", () => {
  const now = Date.parse("2026-12-22T00:00:00.000Z");
  assert.equal(buildBlueskySearchUrl("buyer", now, "https://api.bsky.app").origin, "https://api.bsky.app");
  assert.throws(() => buildBlueskySearchUrl("buyer", now, "https://unapproved.example"), /Unsupported Bluesky public API host/);
});


test("Bluesky query mix reserves three of six requests for category-specific buyer recall", () => {
  const primary = ["primary-1", "primary-2", "primary-3", "primary-4", "primary-5"];
  const recall = ["buyer-1", "buyer-2", "buyer-3", "buyer-4", "buyer-5"];
  const selected = selectBlueskyQueryMix(primary, recall, 2, 6, 3);
  assert.equal(selected.length, 6);
  assert.deepEqual(selected.slice(0, 3), ["buyer-3", "buyer-4", "buyer-5"]);
  assert.deepEqual(selected.slice(3), ["primary-3", "primary-4", "primary-5"]);
  assert.equal(new Set(selected).size, selected.length);
});

test("Bluesky query mix stays bounded and fills from primary when recall is short", () => {
  assert.deepEqual(selectBlueskyQueryMix(["p1", "p2", "p3"], ["r1"], 0, 6, 3), ["r1", "p1", "p2", "p3"]);
  assert.equal(selectBlueskyQueryMix(Array.from({length:20},(_,i)=>"p"+i), Array.from({length:20},(_,i)=>"r"+i), 0, 99, 99).length, 6);
});
