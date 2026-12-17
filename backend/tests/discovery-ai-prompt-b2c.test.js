import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("AI discovery prompt enforces consumer-only B2C intent", () => {
  const source = readFileSync(
    new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url),
    "utf8",
  );
  const start = source.indexOf('instructions:"Classify public social/community posts');
  const end = source.indexOf('",input:', start);
  assert.ok(start >= 0 && end > start, "AI classification prompt must remain discoverable for policy regression tests");
  const prompt = source.slice(start + 'instructions:"'.length, end);
  assert.ok(prompt.includes("individual consumers and households (B2C)"));
  assert.ok(prompt.includes("Exclude B2B procurement and sourcing requests"));
  assert.ok(prompt.includes("requests for suppliers, vendors, manufacturers, wholesalers, distributors"));
  assert.ok(!prompt.includes("A buyer explicitly seeking a supplier"));
  assert.ok(!prompt.includes("business inventory is valid demand"));
});
