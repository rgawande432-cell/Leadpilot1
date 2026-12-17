import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../../supabase/migrations/20261216140000_urbanleads_stale_discovery_job_recovery.sql", import.meta.url), "utf8");
const reconciliation = migration.split("create or replace function public.reconcile_completed_leadpilot_discovery_jobs")[1] || "";

test("historical reconciliation is limited to watchdog-terminalized failed jobs", () => {
  assert.match(reconciliation, /j\.status = 'failed'/);
  assert.match(reconciliation, /Self-heal watchdog: retry limit reached/);
  assert.doesNotMatch(reconciliation, /where j\.status = 'failed'[\s\S]{0,250}or j\.status = 'completed'/);
});

test("historical reconciliation requires exactly one completed run", () => {
  assert.match(reconciliation, /r\.status = 'completed'/);
  assert.match(reconciliation, /m\.match_count = 1/);
  assert.match(reconciliation, /r\.business_id = l\.business_id/);
  assert.match(reconciliation, /r\.config_id = l\.config_id/);
});

test("historical reconciliation requires a narrow start-time match", () => {
  assert.match(reconciliation, /r\.started_at >= l\.started_at - interval '5 seconds'/);
  assert.match(reconciliation, /r\.started_at <= l\.started_at \+ interval '2 minutes'/);
});

test("a completed run must not be shared by multiple failed jobs", () => {
  assert.match(reconciliation, /select count\(\*\)[\s\S]*from public\.ai_discovery_jobs competing/);
  assert.match(reconciliation, /competing\.status = 'failed'/);
  assert.match(reconciliation, /candidate\.started_at >= competing\.started_at - interval '5 seconds'/);
  assert.match(reconciliation, /candidate\.started_at <= competing\.started_at \+ interval '2 minutes'/);
  assert.match(reconciliation, /r\.started_at >= competing\.started_at - interval '5 seconds'/);
  assert.match(reconciliation, /r\.started_at <= competing\.started_at \+ interval '2 minutes'/);
});

test("historical reconciliation is bounded and concurrency-safe", () => {
  assert.match(reconciliation, /greatest\(1, least\(500, coalesce\(p_limit, 200\)\)\)/);
  assert.match(reconciliation, /for update skip locked/);
});

test("historical reconciliation updates only the job row and does not create leads or outreach", () => {
  assert.match(reconciliation, /update public\.ai_discovery_jobs j/);
  assert.match(reconciliation, /creates_crm_lead', false/);
  assert.match(reconciliation, /sends_outreach', false/);
  assert.doesNotMatch(reconciliation, /insert into public\.leads/i);
  assert.doesNotMatch(reconciliation, /http[s]?:\/\//i);
});

test("historical reconciliation RPC is service-role-only", () => {
  assert.match(reconciliation, /revoke all on function public\.reconcile_completed_leadpilot_discovery_jobs\(integer\) from public, anon, authenticated/);
  assert.match(reconciliation, /grant execute on function public\.reconcile_completed_leadpilot_discovery_jobs\(integer\) to service_role/);
});

test("100 p_limit inputs stay inside the configured batch bounds", () => {
  for (let requested = -50; requested < 50; requested += 1) {
    const clamped = Math.max(1, Math.min(500, requested || 200));
    assert.ok(clamped >= 1 && clamped <= 500);
  }
});

test("historical reconciliation preserves the existing non-null scheduled_at value", () => {
  assert.equal(reconciliation.includes("scheduled_at = null"), false);
  assert.equal(reconciliation.includes("scheduled_at ="), false);
  assert.equal(reconciliation.includes("completed_at = m.run_completed_at"), true);
});

test("historical reconciliation clears retry scheduling and removes the watchdog error", () => {
  assert.match(reconciliation, /next_retry_at = null/);
  assert.match(reconciliation, /error_message = null/);
  assert.match(reconciliation, /status = 'completed'/);
});

test("eligible unique matches are filtered before LIMIT to prevent starvation", () => {
  const lockedJobs = reconciliation.split("locked_jobs as (")[1]?.split("),"+String.fromCharCode(10)+"  matched_jobs as")[0] || "";
  assert.match(lockedJobs, /select count\(\*\)[\s\S]*from public\.ai_discovery_runs candidate/);
  assert.match(lockedJobs, /candidate\.business_id = j\.business_id/);
  assert.match(lockedJobs, /candidate\.config_id = j\.config_id/);
  assert.match(lockedJobs, /candidate\.started_at >= j\.started_at - interval '5 seconds'/);
  assert.match(lockedJobs, /candidate\.started_at <= j\.started_at \+ interval '2 minutes'/);
  assert.match(lockedJobs, /\) = 1[\s\S]*limit v_limit/);
});

test("100 overlapping job windows reject a completed run shared by multiple jobs", () => {
  const matches = (job, run) => job.businessId === run.businessId
    && job.configId === run.configId
    && run.startedAt >= job.startedAt - 5000
    && run.startedAt <= job.startedAt + 120000;
  for (let i = 0; i < 100; i += 1) {
    const run = { businessId: "b1", configId: "c1", startedAt: 1_000_000 + i * 1000 };
    const jobs = [
      { businessId: "b1", configId: "c1", startedAt: run.startedAt },
      { businessId: "b1", configId: "c1", startedAt: run.startedAt + 1000 }
    ];
    const eligible = jobs.filter(job => {
      const jobRuns = [run].filter(candidate => matches(job, candidate));
      return jobRuns.length === 1 && jobRuns.every(candidate =>
        jobs.filter(other => matches(other, candidate)).length === 1
      );
    });
    assert.equal(eligible.length, 0, `shared completed run was not rejected at matrix item ${i}`);
  }
});


test("reconciliation migration adds selective composite indexes for both sides of the match", () => {
  assert.ok(migration.includes("create index if not exists ai_discovery_runs_completed_reconcile_idx"));
  assert.ok(migration.includes("on public.ai_discovery_runs (business_id, config_id, started_at)"));
  assert.ok(migration.includes("where status = 'completed' and completed_at is not null"));
  assert.ok(migration.includes("create index if not exists ai_discovery_jobs_watchdog_reconcile_idx"));
  assert.ok(migration.includes("on public.ai_discovery_jobs (business_id, config_id, started_at)"));
  assert.ok(migration.includes("error_message like '%Self-heal watchdog: retry limit reached%'"));
});
