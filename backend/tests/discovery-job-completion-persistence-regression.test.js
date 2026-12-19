import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildDiscoveryRetryQueuePatch } from "../../supabase/functions/leadpilot-discovery-worker/discovery-retry-queue-patch.js";

const worker = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url), "utf8");

test("successful job completion always preserves the NOT NULL scheduled_at column", () => {
  const completion = worker.match(/retryQueuePatch=providerFailed\?buildDiscoveryRetryQueuePatch\(retryDecision,now\):\{update:\{status:"completed",scheduled_at:now,next_retry_at:null,completed_at:now,error_message:null\}/);
  assert.ok(completion, "successful completion must set scheduled_at to the completion timestamp");
  assert.doesNotMatch(worker, /status:"completed",scheduled_at:null/);
});

test("job completion persistence errors are checked and routed through retry handling", () => {
  assert.match(worker, /const jobUpdate=await admin\.from\("ai_discovery_jobs"\)\.update\([\s\S]{0,500}if\(jobUpdate\.error\)/);
  assert.match(worker, /job_completion/);
});

test("run completion persistence errors are checked before marking the job complete", () => {
  assert.match(worker, /const runCompletionWrite=await admin\.from\("ai_discovery_runs"\)/);
  assert.match(worker, /if\(runCompletionWrite\.error\)[\s\S]{0,180}run_completion/);
});

test("retry patches retain a valid scheduled_at value", () => {
  const result = buildDiscoveryRetryQueuePatch({ retry: true, retryAt: "2026-12-17T01:00:00.000Z" }, "2026-12-17T00:00:00.000Z");
  assert.equal(result.update.status, "queued");
  assert.equal(result.update.scheduled_at, "2026-12-17T01:00:00.000Z");
  assert.notEqual(result.update.scheduled_at, null);
});

test("terminal retry patches retain a valid scheduled_at value", () => {
  const result = buildDiscoveryRetryQueuePatch({ retry: false }, "2026-12-17T00:00:00.000Z");
  assert.equal(result.update.status, "failed");
  assert.equal(result.update.scheduled_at, "2026-12-17T00:00:00.000Z");
  assert.notEqual(result.update.scheduled_at, null);
});

test("invalid retry timestamps fail closed without nulling scheduled_at", () => {
  const result = buildDiscoveryRetryQueuePatch({ retry: true, retryAt: "not-a-date" }, "2026-12-17T00:00:00.000Z");
  assert.equal(result.update.status, "failed");
  assert.equal(result.update.scheduled_at, "2026-12-17T00:00:00.000Z");
});

test("100 valid completion timestamps never produce a null scheduled_at", () => {
  for (let i = 0; i < 100; i += 1) {
    const now = new Date(Date.UTC(2026, 11, 17, 0, i, 0)).toISOString();
    const result = buildDiscoveryRetryQueuePatch({ retry: false }, now);
    assert.equal(result.update.scheduled_at, now, `scheduled_at mismatch at matrix item ${i}`);
    assert.notEqual(result.update.scheduled_at, null, `scheduled_at is null at matrix item ${i}`);
  }
});

test("100 valid retry timestamps never produce a null scheduled_at", () => {
  for (let i = 0; i < 100; i += 1) {
    const now = new Date(Date.UTC(2026, 11, 17, 0, i, 0)).toISOString();
    const retryAt = new Date(Date.UTC(2026, 11, 17, 1, i, 0)).toISOString();
    const result = buildDiscoveryRetryQueuePatch({ retry: true, retryAt }, now);
    assert.equal(result.update.scheduled_at, retryAt, `scheduled_at mismatch at retry matrix item ${i}`);
    assert.notEqual(result.update.scheduled_at, null, `scheduled_at is null at retry matrix item ${i}`);
  }
});
