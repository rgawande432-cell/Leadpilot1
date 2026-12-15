const DEFAULT_LIMIT = 3;
const MAX_LIMIT = 5;

/** Validate and fairly bound jobs already atomically claimed by the database RPC. */
export function selectSafeDiscoveryJobBatch(input, options = {}) {
  const reasons = [];
  const requestedLimit = Number(options.limit ?? DEFAULT_LIMIT);
  const limit = Number.isInteger(requestedLimit) ? Math.max(1, Math.min(MAX_LIMIT, requestedLimit)) : DEFAULT_LIMIT;
  const seenJobs = new Set(), seenBusinesses = new Set(), selected = [], rejected = [];
  const list = Array.isArray(input) ? input : [];
  if (!Array.isArray(input)) reasons.push("jobs_not_array");
  if (list.length > MAX_LIMIT) reasons.push("claimed_batch_exceeds_hard_cap");
  for (const job of list) {
    const jobId = typeof job?.id === "string" ? job.id.trim() : "";
    const businessId = typeof job?.business_id === "string" ? job.business_id.trim() : "";
    let reason = "";
    if (!job || typeof job !== "object" || Array.isArray(job)) reason = "job_not_object";
    else if (!jobId) reason = "job_id_missing";
    else if (!businessId) reason = "business_id_missing";
    else if (seenJobs.has(jobId)) reason = "duplicate_job_id";
    else if (seenBusinesses.has(businessId)) reason = "duplicate_business_in_batch";
    else if (job.status && !["queued", "pending", "processing", "running"].includes(String(job.status).toLowerCase())) reason = "job_status_not_claimed";
    else if (job.attempts != null && (!Number.isInteger(Number(job.attempts)) || Number(job.attempts) < 0)) reason = "attempt_count_invalid";
    else if (selected.length >= limit) reason = "batch_limit_reached";
    if (reason) { rejected.push({ jobId: jobId || null, businessId: businessId || null, attempts: Number.isInteger(Number(job?.attempts)) ? Number(job.attempts) : null, reason }); continue; }
    seenJobs.add(jobId); seenBusinesses.add(businessId); selected.push(job);
  }
  return { jobs:selected, rejected, requested:list.length, selected:selected.length, rejectedCount:rejected.length, limit, reasons, preservesBusinessScope:true, createsCrmLead:false, sendsOutreach:false };
}


/**
 * Release only jobs rejected because the batch already contains that business
 * or the safe batch limit was reached. A duplicate job ID must never release
 * the same row that may already have been selected.
 */
export function buildClaimedJobReleasePatch(rejection, now = new Date().toISOString()) {
  const id = typeof rejection?.jobId === "string" ? rejection.jobId.trim() : "";
  const attempts = rejection?.attempts;
  const allowedReason = ["duplicate_business_in_batch", "batch_limit_reached"].includes(rejection?.reason);
  const validNow = typeof now === "string" && Number.isFinite(Date.parse(now));
  if (!id || !allowedReason || !Number.isInteger(attempts) || attempts < 1 || !validNow) {
    return { eligible: false, reason: "release_not_safe" };
  }
  return {
    eligible: true,
    id,
    expectedAttempts: attempts,
    update: {
      status: "queued",
      attempts: Math.max(0, attempts - 1),
      scheduled_at: now,
      next_retry_at: null,
      started_at: null,
      completed_at: null,
      error_message: null
    }
  };
}
/** Summarize persistence outcomes without treating a failed run/job write as success. */
export function buildWorkerPersistenceSummary(reports, releaseErrors) {
  const safeReports = Array.isArray(reports) ? reports : [];
  const safeReleaseErrors = Array.isArray(releaseErrors) ? releaseErrors : [];
  const jobPersistenceFailures = safeReports.filter((r) => r?.job_state_persisted === false).length;
  const runPersistenceFailures = safeReports.filter((r) => r?.run_failure_persisted === false).length;
  const persistenceFailures = safeReports.filter((r) =>
    r?.job_state_persisted === false || r?.run_failure_persisted === false
  ).length;
  return {
    success: safeReleaseErrors.length === 0 && persistenceFailures === 0,
    persistenceFailures,
    jobPersistenceFailures,
    runPersistenceFailures,
    releaseFailures: safeReleaseErrors.length
  };
}
