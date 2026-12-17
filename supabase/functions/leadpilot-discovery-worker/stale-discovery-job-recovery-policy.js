const asTime = (value) => {
  const parsed = Date.parse(value ?? "");
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * Pure decision helper mirroring recover_stale_leadpilot_discovery_jobs.
 * A stale running job is retried in place (same ID/business scope) until its
 * attempt budget is exhausted; it is never promoted to a lead or outreach.
 */
export function evaluateStaleDiscoveryJobRecovery(job = {}, options = {}) {
  const candidate = job && typeof job === "object" && !Array.isArray(job) ? job : {};
  const now = asTime(options.now ?? Date.now());
  const staleMinutesRaw = Number(options.staleMinutes ?? 20);
  const staleMinutes = Number.isInteger(staleMinutesRaw) ? Math.max(10, Math.min(120, staleMinutesRaw)) : 20;
  const startedAt = asTime(candidate.started_at);
  const attempts = Number(candidate.attempts ?? 0);
  const maxAttempts = Number(candidate.max_attempts ?? 3);
  const reasons = [];

  if (!job || typeof job !== "object" || Array.isArray(job)) reasons.push("job_invalid");
  if (String(candidate.status ?? "").toLowerCase() !== "running") reasons.push("job_not_running");
  if (now === null) reasons.push("clock_invalid");
  if (startedAt === null) reasons.push("started_at_missing_or_invalid");
  if (!Number.isInteger(attempts) || attempts < 0) reasons.push("attempts_invalid");
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) reasons.push("max_attempts_invalid");

  const ageMs = now !== null && startedAt !== null ? now - startedAt : null;
  if (ageMs !== null && ageMs < 0) reasons.push("started_in_future");
  if (ageMs !== null && ageMs < staleMinutes * 60_000) reasons.push("job_not_stale");

  const eligible = reasons.length === 0;
  const retry = eligible && attempts < maxAttempts;
  const ageSeconds = ageMs === null || ageMs < 0 ? null : Math.floor(ageMs / 1000);

  return {
    eligible,
    action: !eligible ? "none" : retry ? "requeue_same_job" : "mark_terminal_failed",
    reason: reasons[0] ?? (retry ? "stale_job_with_attempts_remaining" : "stale_job_attempt_budget_exhausted"),
    reasons,
    ageSeconds,
    staleMinutes,
    attempts: Number.isInteger(attempts) ? attempts : null,
    maxAttempts: Number.isInteger(maxAttempts) ? maxAttempts : null,
    preservesJobId: true,
    preservesBusinessScope: true,
    createsCrmLead: false,
    sendsOutreach: false,
  };
}
