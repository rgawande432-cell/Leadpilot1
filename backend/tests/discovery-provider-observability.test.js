import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url), "utf8");

test("discovery reports distinguish provider results from approved public-post URLs", () => {
  assert.match(worker, /provider_results_returned:all\.length/);
  assert.match(worker, /approved_public_post_urls:unique\.size/);
  assert.match(worker, /rejected_non_post_results:Math\.max\(0,all\.length-unique\.size\)/);
});

test("non-post search results are explained without being promoted to prospects", () => {
  assert.match(worker, /Search providers returned \$\{all\.length\} result\(s\), but none matched the approved public-post URL policy/);
  assert.match(worker, /No raw result was promoted to a prospect or lead/);
});
