import test from "node:test";
import assert from "node:assert/strict";
import { buildBlueskyPostQueries } from "../../supabase/functions/leadpilot-discovery-worker/query-builder.js";

test("Bluesky construction recall uses household construction intent, not generic profile labels", () => {
  const queries = buildBlueskyPostQueries("Construction services", "Pune, Maharashtra", ["construction", "builder"], []);
  for (const expected of [
    "Pune need house construction",
    "Pune looking for house construction",
    "Pune mujhe house construction chahiye",
    "Pune ghar banwana",
  ]) {
    assert.ok(queries.some((query) => query.startsWith(expected)), "missing query: " + expected);
  }
  assert.ok(!queries.some((query) => query.includes("construction services ka price")));
  assert.ok(queries.every((query) => query.length <= 180));
});
