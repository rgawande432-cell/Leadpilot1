import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url),
  "utf8",
);
const aiBlock = source.slice(
  source.indexOf("async function aiAnalyze"),
  source.indexOf("async function createDailyDraft"),
);

test("AI qualification is explicitly B2C-only and rejects B2B procurement", () => {
  assert.ok(aiBlock.includes("individual consumers and households (B2C)"));
  assert.ok(aiBlock.includes("personal or household need"));
  assert.ok(aiBlock.includes("Exclude B2B procurement and sourcing requests"));
  assert.match(aiBlock, /suppliers, vendors, manufacturers, wholesalers, distributors, dealers, stockists/);
  assert.match(aiBlock, /purchase orders, RFQs, or business inventory/);
  assert.match(aiBlock, /seller advertisements/);
});
