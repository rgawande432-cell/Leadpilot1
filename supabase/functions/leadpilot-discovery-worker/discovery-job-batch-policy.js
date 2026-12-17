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
    if (reason) { rejected.push({ jobId: jobId || null, businessId: businessId || null, reason }); continue; }
    seenJobs.add(jobId); seenBusinesses.add(businessId); selected.push(job);
  }
  return { jobs:selected, rejected, requested:list.length, selected:selected.length, rejectedCount:rejected.length, limit, reasons, preservesBusinessScope:true, createsCrmLead:false, sendsOutreach:false };
}


/** Release a database-claimed job that the in-memory batch policy did not select. */
export function buildRejectedClaimReleasePatch(job, reason, now = Date.now()) {
  const timestamp = new Date(Number.isFinite(Date.parse(String(now))) ? Date.parse(String(now)) : Number(now)).toISOString();
  const attempts = Number.isFinite(Number(job?.attempts)) ? Math.max(0, Math.floor(Number(job.attempts)) - 1) : 0;
  const priorError = String(job?.error_message || "").slice(0, 600);
  return {
    status: "queued",
    scheduled_at: new Date(Date.parse(timestamp) + 60_000).toISOString(),
    next_retry_at: null,
    started_at: null,
    completed_at: null,
    attempts,
    error_message: (priorError + " | Claim released without processing: " + String(reason || "batch_policy_rejected")).trim().slice(-1000),
    metadata: {
      ...(job?.metadata && typeof job.metadata === "object" && !Array.isArray(job.metadata) ? job.metadata : {}),
      last_claim_rejection: { reason: String(reason || "batch_policy_rejected").slice(0, 80), at: timestamp },
    },
  };
}
