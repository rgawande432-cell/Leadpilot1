import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../../.github/workflows/urbanleads-quality.yml", import.meta.url), "utf8");
const pullRequest = workflow.match(/^  pull_request:\n([\s\S]*?)(?=^\S|\Z)/m)?.[1] ?? "";
const push = workflow.match(/^  push:\n([\s\S]*?)(?=^  pull_request:)/m)?.[1] ?? "";

test("release quality workflow runs for the AI Dukaan completion PR base branch", () => {
  assert.match(pullRequest, /branches:\s*\[[^\]]*feat\/ai-dukaan-manager-batch4/);
});

test("release quality workflow audits Wrangler and static response headers on push and pull request", () => {
  for (const [event, block] of [["push", push], ["pull_request", pullRequest]]) {
    assert.match(block, /wrangler\.jsonc/, `${event} path filter must include Wrangler config`);
    assert.match(block, /dist\/_headers/, `${event} path filter must include static response headers`);
  }
});
