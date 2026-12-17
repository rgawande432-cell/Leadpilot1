import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("AI discovery prompt enforces consumer-only B2C intent", () => {
  const source = readFileSync(
    new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url),
    "utf8",
  );
  const match = source.match(/instructions:"(Classify public social\\/community posts[^"]*)",input:/);
  assert.ok(match, "AI classification prompt must remain discoverable for policy regression tests");
  const prompt = match[1];
  assert.match(prompt, /individual consumers and households \\(B2C\\)/);
  assert.match(prompt, /Exclude B2B procurement and sourcing requests/);
  assert.match(prompt, /requests for suppliers, vendors, manufacturers, wholesalers, distributors/);
  assert.doesNotMatch(prompt, /A buyer explicitly seeking a supplier.*valid demand/);
  assert.doesNotMatch(prompt, /business inventory.*valid demand/);
});
