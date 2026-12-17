import test from "node:test";
import assert from "node:assert/strict";
import { buildCompletedDiscoveryQueuePatch, buildDiscoveryRetryQueuePatch } from "../../supabase/functions/leadpilot-discovery-worker/discovery-retry-queue-patch.js";

const now = "2026-12-17T13:30:00.000Z";

test("successful discovery completion preserves the NOT NULL scheduled_at column", () => {
  const patch = buildCompletedDiscoveryQueuePatch(now);
  assert.equal(patch.update.status, "completed");
  assert.equal(patch.update.scheduled_at, now);
  assert.equal(patch.update.completed_at, now);
  assert.equal(patch.update.next_retry_at, null);
});

test("terminal retry failure preserves the NOT NULL scheduled_at column", () => {
  const patch = buildDiscoveryRetryQueuePatch({ retry: false }, now);
  assert.equal(patch.update.status, "failed");
  assert.equal(patch.update.scheduled_at, now);
  assert.equal(patch.update.next_retry_at, null);
  assert.equal(patch.update.completed_at, now);
});

test("retryable failure schedules both queue timestamps", () => {
  const retryAt = "2026-12-17T13:45:00.000Z";
  const patch = buildDiscoveryRetryQueuePatch({ retry: true, retryAt }, now);
  assert.equal(patch.update.status, "queued");
  assert.equal(patch.update.scheduled_at, retryAt);
  assert.equal(patch.update.next_retry_at, retryAt);
  assert.equal(patch.update.completed_at, null);
});
