/**
 * Translate a retry decision into the existing discovery-job queue columns.
 * The claim RPC only selects queued jobs whose scheduled_at and next_retry_at are due.
 */
export function buildDiscoveryRetryQueuePatch(decision, now = new Date().toISOString()) {
  const validNow = typeof now === "string" && Number.isFinite(Date.parse(now));
  const retryAt = typeof decision?.retryAt === "string" && Number.isFinite(Date.parse(decision.retryAt))
    ? new Date(decision.retryAt).toISOString()
    : null;
  if (decision?.retry === true && retryAt && validNow) {
    return {
      status: "queued",
      scheduled_at: retryAt,
      next_retry_at: retryAt,
      completed_at: null,
      error_message: "Transient discovery failure; safely re-queued for retry.",
      retry_queue_state: "scheduled",
      createsCrmLead: false,
      sendsOutreach: false,
    };
  }
  return {
    status: "failed",
    scheduled_at: null,
    next_retry_at: null,
    completed_at: validNow ? new Date(now).toISOString() : new Date().toISOString(),
    error_message: "Discovery retry not scheduled; manual investigation may be required.",
    retry_queue_state: "terminal",
    createsCrmLead: false,
    sendsOutreach: false,
  };
}
