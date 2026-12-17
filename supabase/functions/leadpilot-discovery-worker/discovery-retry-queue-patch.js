/**
 * Translate retry decisions into columns already present on ai_discovery_jobs.
 * claim_leadpilot_discovery_jobs selects queued jobs once scheduled_at and
 * next_retry_at are due.
 */
export function buildDiscoveryRetryQueuePatch(decision, now = new Date().toISOString()) {
  const validNow = typeof now === "string" && Number.isFinite(Date.parse(now));
  const retryAt = typeof decision?.retryAt === "string" && Number.isFinite(Date.parse(decision.retryAt))
    ? new Date(decision.retryAt).toISOString()
    : null;
  if (decision?.retry === true && retryAt && validNow) {
    return {
      update: {
        status: "queued",
        scheduled_at: retryAt,
        next_retry_at: retryAt,
        completed_at: null,
        error_message: "Transient discovery failure; safely re-queued for retry.",
      },
      queueState: "scheduled",
      createsCrmLead: false,
      sendsOutreach: false,
    };
  }
  return {
    update: {
      status: "failed",
      scheduled_at: validNow ? new Date(now).toISOString() : new Date().toISOString(),
      next_retry_at: null,
      completed_at: validNow ? new Date(now).toISOString() : new Date().toISOString(),
      error_message: "Discovery retry not scheduled; manual investigation may be required.",
    },
    queueState: "terminal",
    createsCrmLead: false,
    sendsOutreach: false,
  };
}

/** Keep the NOT NULL scheduled_at column valid after successful completion. */
export function buildCompletedDiscoveryQueuePatch(now = new Date().toISOString()) {
  const completedAt = typeof now === "string" && Number.isFinite(Date.parse(now))
    ? new Date(now).toISOString()
    : new Date().toISOString();
  return {
    update: {
      status: "completed",
      scheduled_at: completedAt,
      next_retry_at: null,
      completed_at: completedAt,
      error_message: null,
    },
    queueState: "not_needed",
    createsCrmLead: false,
    sendsOutreach: false,
  };
}
