import test from "node:test";
import assert from "node:assert/strict";
import { buildDiscoveryRetryQueuePatch, buildCompletedDiscoveryQueuePatch } from "../../supabase/functions/leadpilot-discovery-worker/discovery-retry-queue-patch.js";

const validDate = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));

test("successful retry scheduling always preserves the NOT NULL scheduled_at invariant", () => {
  const now = "2026-12-17T10:00:00.000Z";
  const retryAt = "2026-12-17T10:05:00.000Z";
  const result = buildDiscoveryRetryQueuePatch({ retry: true, retryAt }, now);
  assert.equal(result.update.status, "queued");
  assert.equal(result.update.scheduled_at, retryAt);
  assert.equal(result.update.next_retry_at, retryAt);
  assert.equal(result.update.completed_at, null);
  assert.equal(result.createsCrmLead, false);
  assert.equal(result.sendsOutreach, false);
});

test("terminal retry decisions preserve scheduled_at and clear retry metadata", () => {
  const now = "2026-12-17T10:00:00.000Z";
  const result = buildDiscoveryRetryQueuePatch({ retry: false, retryAt: null }, now);
  assert.equal(result.update.status, "failed");
  assert.equal(result.update.scheduled_at, now);
  assert.equal(result.update.next_retry_at, null);
  assert.equal(result.update.completed_at, now);
  assert.equal(result.createsCrmLead, false);
  assert.equal(result.sendsOutreach, false);
});

test("100 valid retry instants never produce a null or invalid scheduled_at", () => {
  const base = Date.parse("2026-12-17T00:00:00.000Z");
  for (let i = 0; i < 100; i += 1) {
    const now = new Date(base + i * 60_000).toISOString();
    const retryAt = new Date(base + (i + 1) * 60_000).toISOString();
    const result = buildDiscoveryRetryQueuePatch({ retry: true, retryAt }, now);
    assert.equal(result.update.status, "queued", "case " + i);
    assert.ok(validDate(result.update.scheduled_at), "scheduled_at case " + i);
    assert.equal(result.update.scheduled_at, retryAt, "scheduled_at case " + i);
    assert.equal(result.update.next_retry_at, retryAt, "next_retry_at case " + i);
    assert.equal(result.update.completed_at, null, "completed_at case " + i);
    assert.equal(result.createsCrmLead, false, "CRM invariant case " + i);
    assert.equal(result.sendsOutreach, false, "outreach invariant case " + i);
  }
});

test("100 malformed retry instants fail closed without violating scheduled_at", () => {
  const base = Date.parse("2026-12-17T00:00:00.000Z");
  const invalidValues = [null, "", "not-a-date", "2026-99-99", 0, {}, [], true, "2026-13-17", "tomorrow"];
  for (let i = 0; i < 100; i += 1) {
    const now = new Date(base + i * 60_000).toISOString();
    const retryAt = invalidValues[i % invalidValues.length];
    const result = buildDiscoveryRetryQueuePatch({ retry: true, retryAt }, now);
    assert.equal(result.update.status, "failed", "case " + i);
    assert.ok(validDate(result.update.scheduled_at), "scheduled_at case " + i);
    assert.equal(result.update.next_retry_at, null, "next_retry_at case " + i);
    assert.ok(validDate(result.update.completed_at), "completed_at case " + i);
    assert.equal(result.queueState, "terminal", "queue state case " + i);
    assert.equal(result.createsCrmLead, false, "CRM invariant case " + i);
    assert.equal(result.sendsOutreach, false, "outreach invariant case " + i);
  }
});

test("invalid worker clock still cannot write a null scheduled_at", () => {
  for (const now of [null, "", "invalid", 0, {}, []]) {
    const result = buildDiscoveryRetryQueuePatch({ retry: false }, now);
    assert.ok(validDate(result.update.scheduled_at));
    assert.ok(validDate(result.update.completed_at));
    assert.equal(result.update.status, "failed");
  }
});

test("retry helper never writes ingestion or source publication time into queue scheduling", () => {
  const sourcePublishedAt = "2024-01-01T00:00:00.000Z";
  const now = "2026-12-17T10:00:00.000Z";
  const retryAt = "2026-12-17T10:05:00.000Z";
  const result = buildDiscoveryRetryQueuePatch({ retry: true, retryAt, publishedAt: sourcePublishedAt }, now);
  assert.equal(result.update.scheduled_at, retryAt);
  assert.notEqual(result.update.scheduled_at, sourcePublishedAt);
});

test("successful completion always persists a valid non-null scheduled_at and clears retry metadata", () => {
  const base = Date.parse("2026-12-17T00:00:00.000Z");
  for (let i = 0; i < 100; i += 1) {
    const now = new Date(base + i * 60_000).toISOString();
    const result = buildCompletedDiscoveryQueuePatch(now);
    assert.equal(result.update.status, "completed");
    assert.ok(validDate(result.update.scheduled_at));
    assert.equal(result.update.scheduled_at, now);
    assert.equal(result.update.next_retry_at, null);
    assert.equal(result.update.completed_at, now);
    assert.equal(result.createsCrmLead, false);
    assert.equal(result.sendsOutreach, false);
  }
});

test("invalid completion clock falls back to a safe timestamp instead of null", () => {
  for (const now of [null, "", "invalid", 0, {}, []]) {
    const result = buildCompletedDiscoveryQueuePatch(now);
    assert.ok(validDate(result.update.scheduled_at));
    assert.ok(validDate(result.update.completed_at));
    assert.equal(result.update.status, "completed");
    assert.equal(result.update.next_retry_at, null);
  }
});
