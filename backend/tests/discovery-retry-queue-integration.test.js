import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url), "utf8");
const patch = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/discovery-retry-queue-patch.js", import.meta.url), "utf8");

test("worker routes successful and failed jobs through the queue timestamp invariant helper", () => {
  assert.match(worker, /buildCompletedDiscoveryQueuePatch/);
  assert.match(worker, /buildDiscoveryRetryQueuePatch/);
  assert.match(worker, /providerFailed\?buildDiscoveryRetryQueuePatch\(retryDecision,now\):buildCompletedDiscoveryQueuePatch\(now\)/);
  assert.match(worker, /verifyDiscoveryJobQueueWrite/);
});

test("both terminal and retry queue patches preserve non-null scheduled_at and never create CRM leads", () => {
  assert.match(patch, /scheduled_at: retryAt/);
  assert.match(patch, /scheduled_at: validNow \? new Date\(now\)\.toISOString\(\) : new Date\(\)\.toISOString\(\)/);
  assert.match(patch, /createsCrmLead: false/);
  assert.match(patch, /sendsOutreach: false/);
});
