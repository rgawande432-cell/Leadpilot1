import test from "node:test";
import assert from "node:assert/strict";
import { buildBlueskyPostQueries } from "../../supabase/functions/leadpilot-discovery-worker/query-builder.js";
import { buildBlueskySearchUrl, BLUESKY_FRESHNESS_WINDOW_DAYS, selectBlueskyQueryMix } from "../../supabase/functions/leadpilot-discovery-worker/bluesky-search-policy.js";

test("Bluesky budget defaults to five locality-targeted primary queries and one recall query", () => {
  const primary = buildBlueskyPostQueries("real estate", "Pune", ["flat", "apartment", "2BHK"], []);
  const recall = ["Pune recall-only phrase alpha", "Pune recall-only phrase beta", "Pune recall-only phrase gamma"];
  const selected = selectBlueskyQueryMix(primary, recall, 0, 6);
  assert.equal(selected.length, 6);
  assert.equal(selected.filter(query => recall.includes(query)).length, 1);
  assert.equal(selected.filter(query => primary.includes(query)).length, 5);
  assert.ok(selected.filter(query => primary.includes(query)).every(query => /^Pune\s/i.test(query)));
  assert.equal(new Set(selected).size, selected.length);
});

test("Bluesky query selection remains deterministic and rotates within the bounded budget", () => {
  const primary = ["Pune need a flat", "Pune looking to buy a flat", "Pune looking for an apartment", "Pune need a 2BHK", "Pune property viewing", "Pune buying a house"];
  const recall = ["Pune flat price", "Pune apartment budget"];
  const first = selectBlueskyQueryMix(primary, recall, 2, 6);
  assert.deepEqual(first, selectBlueskyQueryMix(primary, recall, 2, 6));
  assert.equal(first.length, 6);
  assert.equal(first.filter(query => recall.includes(query)).length, 1);
  assert.ok(first.filter(query => primary.includes(query)).length >= 5);
});

test("Bluesky search API lookback remains exactly the 21-day qualification window", () => {
  const now = Date.parse("2026-12-22T12:00:00.000Z");
  const url = buildBlueskySearchUrl("Pune looking to buy a flat", now);
  assert.equal(BLUESKY_FRESHNESS_WINDOW_DAYS, 21);
  assert.equal(url.searchParams.get("since"), new Date(now - 21 * 86400000).toISOString());
  assert.equal(url.searchParams.get("limit"), "25");
  assert.equal(url.searchParams.get("sort"), "latest");
});
