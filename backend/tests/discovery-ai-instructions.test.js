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

test("AI qualification is restricted to individual consumer and household demand", () => {
  assert.ok(aiBlock.includes("individual consumer or household"));
  assert.ok(aiBlock.includes("personal or household use"));
  assert.ok(aiBlock.includes("Exclude business procurement"));
  assert.ok(aiBlock.includes("supplier/vendor/manufacturer/distributor sourcing"));
  assert.ok(aiBlock.includes("wholesale or bulk purchasing"));
  assert.ok(aiBlock.includes("purchase orders"));
  assert.match(aiBlock, /Never classify a seller promoting their own business as a buyer/);
});
