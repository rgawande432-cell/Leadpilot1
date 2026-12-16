import test from "node:test";
import assert from "node:assert/strict";
import { evaluateStaleDiscoveryJobRecovery } from "../../supabase/functions/leadpilot-discovery-worker/stale-discovery-job-recovery-policy.js";

const now = "2026-12-16T14:00:00.000Z";
const base = { id: "job-1", business_id: "business-1", status: "running", started_at: "2026-12-16T13:30:00.000Z", attempts: 1, max_attempts: 3 };
const decide = (job = {}, options = {}) => evaluateStaleDiscoveryJobRecovery({ ...base, ...job }, { now, ...options });

test("requeues stale running job with attempts remaining", () => assert.equal(decide().action, "requeue_same_job"));
test("does not reclaim recently started job", () => assert.equal(decide({ started_at: "2026-12-16T13:50:01.000Z" }).reason, "job_not_stale"));
test("marks stale job terminal when attempt budget exhausted", () => assert.equal(decide({ attempts: 3 }).action, "mark_terminal_failed"));
test("does not reclaim queued job", () => assert.equal(decide({ status: "queued" }).reason, "job_not_running"));
test("does not reclaim completed job", () => assert.equal(decide({ status: "completed" }).reason, "job_not_running"));
test("does not reclaim failed job", () => assert.equal(decide({ status: "failed" }).reason, "job_not_running"));
test("requires a valid started_at timestamp", () => assert.equal(decide({ started_at: "invalid" }).reason, "started_at_missing_or_invalid"));
test("requires a valid clock", () => assert.equal(decide({}, { now: "invalid" }).reason, "clock_invalid"));
test("rejects future started_at", () => assert.equal(decide({ started_at: "2026-12-16T14:01:00.000Z" }).reason, "started_in_future"));
test("rejects negative attempts", () => assert.equal(decide({ attempts: -1 }).reason, "attempts_invalid"));
test("rejects fractional attempts", () => assert.equal(decide({ attempts: 1.5 }).reason, "attempts_invalid"));
test("rejects invalid max attempts", () => assert.equal(decide({ max_attempts: 0 }).reason, "max_attempts_invalid"));
test("rejects fractional max attempts", () => assert.equal(decide({ max_attempts: 2.5 }).reason, "max_attempts_invalid"));
test("clamps stale threshold to at least ten minutes", () => assert.equal(decide({ started_at: "2026-12-16T13:49:59.000Z" }, { staleMinutes: 1 }).reason, "job_not_stale"));
test("clamps stale threshold to at most two hours", () => assert.equal(decide({}, { staleMinutes: 999 }).staleMinutes, 120));
test("defaults invalid stale threshold to twenty minutes", () => assert.equal(decide({}, { staleMinutes: "bad" }).staleMinutes, 20));
test("honors exact stale threshold boundary", () => assert.equal(decide({ started_at: "2026-12-16T13:40:00.000Z" }).eligible, true));
test("does not reclaim one millisecond before threshold", () => assert.equal(decide({ started_at: "2026-12-16T13:40:00.001Z" }).eligible, false));
test("reports age in whole seconds", () => assert.equal(decide().ageSeconds, 1800));
test("does not create a CRM lead", () => assert.equal(decide().createsCrmLead, false));
test("does not send outreach", () => assert.equal(decide().sendsOutreach, false));
test("preserves the same job identity", () => assert.equal(decide().preservesJobId, true));
test("preserves business scope", () => assert.equal(decide().preservesBusinessScope, true));
test("does not retry after max attempts", () => assert.equal(decide({ attempts: 5, max_attempts: 5 }).action, "mark_terminal_failed"));
test("retry remains possible one attempt before limit", () => assert.equal(decide({ attempts: 2, max_attempts: 3 }).action, "requeue_same_job"));
test("zero attempts is valid for a stale claimed job", () => assert.equal(decide({ attempts: 0 }).eligible, true));
test("non-object input fails closed", () => assert.equal(evaluateStaleDiscoveryJobRecovery(null, { now }).eligible, false));
test("array input fails closed", () => assert.equal(evaluateStaleDiscoveryJobRecovery([], { now }).eligible, false));
test("does not infer started_at from created_at", () => assert.equal(decide({ started_at: null, created_at: "2026-12-16T12:00:00.000Z" }).eligible, false));
test("does not treat an empty status as running", () => assert.equal(decide({ status: "" }).eligible, false));
test("terminal decision is explicit when attempts equal maximum", () => assert.equal(decide({ attempts: 3, max_attempts: 3 }).reason, "stale_job_attempt_budget_exhausted"));
test("freshly running jobs stay untouched even with exhausted attempts", () => assert.equal(decide({ attempts: 3, started_at: "2026-12-16T13:55:00.000Z" }).action, "none"));
test("one hundred stale threshold boundary cases are deterministic", () => {
  for (let minute = 0; minute < 100; minute++) {
    const started = new Date(Date.parse(now) - minute * 60_000).toISOString();
    const result = decide({ started_at: started }, { staleMinutes: 20 });
    assert.equal(result.eligible, minute >= 20, "minute=" + minute);
  }
});
