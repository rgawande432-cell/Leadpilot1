import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url), "utf8");
const patch = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/discovery-retry-queue-patch.js", import.meta.url), "utf8");

test("worker routes successful and failed jobs through the queue timestamp invariant helper", () => {
  assert.match(worker, /buildCompletedDiscoveryQueuePatch/);
  assert.match(worker, /buildDiscoveryRetryQueuePatch/);
  assert.match(worker, /runFailed\?buildDiscoveryRetryQueuePatch\(retryDecision,now\):buildCompletedDiscoveryQueuePatch\(now\)/);
  assert.match(worker, /verifyDiscoveryJobQueueWrite/);
});

test("both terminal and retry queue patches preserve non-null scheduled_at and never create CRM leads", () => {
  assert.match(patch, /scheduled_at: retryAt/);
  assert.match(patch, /scheduled_at: validNow \? new Date\(now\)\.toISOString\(\) : new Date\(\)\.toISOString\(\)/);
  assert.match(patch, /createsCrmLead: false/);
  assert.match(patch, /sendsOutreach: false/);
});


test("research persistence failures fail the run and route the job through retry handling", () => {
  assert.match(worker, /let persistenceFailed=false/);
  assert.match(worker, /persistenceFailed=true/);
  assert.match(worker, /const runFailed=providerFailed\\|\\|persistenceFailed/);
  assert.match(worker, /const runStatus=runFailed\\?"failed":"completed"/);
  assert.match(worker, /error_summary:runFailed\\?failureNote:null/);
  assert.match(worker, /const retryQueuePatch=runFailed\\?buildDiscoveryRetryQueuePatch/);
});

test("provider and worker exception messages are sanitized before run/source-health persistence", () => {
  assert.match(worker, /const providerErrorClass=buildDiscoveryRunObservability/);
  assert.match(worker, /Provider error class/);
  assert.match(worker, /error_summary:safeFailureSummary/);
  assert.doesNotMatch(worker, /providerErrors\\.slice\\(0,5\\)\\.join/);
});
