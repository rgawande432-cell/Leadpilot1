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

test("AI qualification accepts genuine buyer demand for suppliers and manufacturers", () => {
  assert.match(aiBlock, /supplier, vendor, manufacturer, wholesaler, distributor, or stockist/);
  assert.ok(aiBlock.includes("do not reject a post solely because it uses supplier/vendor wording"));
  assert.ok(aiBlock.includes("businesses promoting themselves as suppliers/vendors/manufacturers"));
  assert.match(aiBlock, /subcontractor or labour recruitment/);
  assert.equal(aiBlock.includes("supplier/vendor/subcontractor/labour requests"), false);
});
