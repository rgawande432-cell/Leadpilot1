import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/index.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../../supabase/migrations/20261218180000_urbanleads_stale_discovery_job_recovery.sql", import.meta.url), "utf8");

test("worker recovery threshold is earlier than the 15-minute watchdog cutoff", () => {
  const match = worker.match(/recover_stale_leadpilot_discovery_jobs",\{p_stale_minutes:(\d+),p_limit:200\}/);
  assert.ok(match, "worker must call the stale recovery RPC with a bounded threshold");
  assert.equal(Number(match[1]), 10);
  assert.ok(Number(match[1]) < 15);
});

test("migration defaults stale recovery to ten minutes and 200 jobs", () => {
  assert.match(migration, /p_stale_minutes integer default 10/);
  assert.match(migration, /coalesce\(p_stale_minutes, 10\)/);
  assert.match(migration, /p_limit integer default 200/);
  assert.match(migration, /greatest\(1, least\(200, coalesce\(p_limit, 200\)\)\)/);
});

test("migration clamps recovery to 5 through 14 minutes, before watchdog cutoff", () => {
  assert.match(migration, /greatest\(5, least\(14, coalesce\(p_stale_minutes, 10\)\)\)/);
  assert.doesNotMatch(migration, /greatest\(10, least\(120/);
});

test("100 allowed recovery threshold inputs remain below the watchdog threshold", () => {
  for (let requested = -50; requested < 50; requested += 1) {
    const clamped = Math.max(5, Math.min(14, requested || 10));
    assert.ok(clamped >= 5 && clamped <= 14);
    assert.ok(clamped < 15, `threshold ${clamped} reached watchdog boundary`);
  }
});

test("stale recovery runs before the worker claims a new batch", () => {
  const recovery = worker.indexOf('rpc("recover_stale_leadpilot_discovery_jobs"');
  const claim = worker.indexOf('rpc("claim_leadpilot_discovery_jobs"');
  assert.ok(recovery >= 0 && claim > recovery);
});

test("worker recovery capacity covers at least 100 stale jobs per invocation", () => {
  const recovery = worker.indexOf('recover_stale_leadpilot_discovery_jobs');
  assert.ok(recovery >= 0);
  const recoveryCall = worker.slice(recovery, recovery + 120);
  assert.match(recoveryCall, /p_limit:200/);
});
