const DEFAULTS = Object.freeze({ maxAttempts: 6, baseDelayMs: 5 * 60 * 1000, maxDelayMs: 6 * 60 * 60 * 1000, jitterRatio: 0.2 });
const NON_RETRYABLE = /\b(401|403|404|invalid api key|unauthorized|forbidden|missing .*configuration|configuration missing|unsupported|invalid request)\b/i;
const RETRYABLE_STATUS = /\b(408|425|429|500|502|503|504)\b/;
const RETRYABLE_TEXT = /(timeout|timed out|temporar|rate.?limit|too many requests|connection reset|network|fetch failed|socket|unavailable|overloaded|try again|gateway)/i;
 // PostgreSQL transient classes/codes: connection exceptions, serialization/deadlock,
 // lock contention, statement cancellation/timeouts, and connection-capacity pressure.
 const RETRYABLE_DATABASE_CODE = /^(08[A-Z0-9]{3}|40001|40P01|55P03|57014|53300|53400)$/i;

function stableHash(value) {
  let hash = 2166136261;
  for (const char of String(value ?? "")) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

function parseRetryAfter(value, now) {
  if (value == null || value === "") return NaN;
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric >= 0) return now + numeric * 1000;
  const date = Date.parse(String(value));
  return Number.isFinite(date) && date > now ? date : NaN;
}

/**
 * Deterministic retry scheduler for discovery jobs. It only calculates queue
 * metadata; callers remain responsible for persisting status/next_retry_at.
 */
export function evaluateDiscoveryRetry(input = {}, options = {}) {
  const reasons = [];
  const nowValue = options.now ?? input.now ?? Date.now();
  const now = Number.isFinite(nowValue) ? nowValue : Date.parse(String(nowValue));
  const attempt = Number(input.attempts ?? 1);
  const maxAttempts = Number.isInteger(options.maxAttempts) && options.maxAttempts > 0 ? options.maxAttempts : DEFAULTS.maxAttempts;
  const baseDelayMs = Number.isFinite(options.baseDelayMs) && options.baseDelayMs > 0 ? options.baseDelayMs : DEFAULTS.baseDelayMs;
  const maxDelayMs = Number.isFinite(options.maxDelayMs) && options.maxDelayMs >= baseDelayMs ? options.maxDelayMs : DEFAULTS.maxDelayMs;
  const jitterRatio = Number.isFinite(options.jitterRatio) ? Math.max(0, Math.min(0.5, options.jitterRatio)) : DEFAULTS.jitterRatio;
  const message = String(input.error ?? input.message ?? "").trim();
  const status = Number(input.httpStatus);
  const errorCode = String(input.errorCode ?? "").trim();
  const retryAfterAt = parseRetryAfter(input.retryAfter, now);

  if (!Number.isFinite(now)) reasons.push("clock_invalid");
  if (!Number.isInteger(attempt) || attempt < 1) reasons.push("attempt_invalid");
  if (!message && !Number.isFinite(status)) reasons.push("failure_reason_missing");
  if (input.cancelled === true) reasons.push("job_cancelled");
  if (input.permanent === true || NON_RETRYABLE.test(message) || [400, 401, 403, 404, 405, 410, 422].includes(status)) reasons.push("failure_non_retryable");
  const transient = RETRYABLE_STATUS.test(message) || RETRYABLE_TEXT.test(message) ||
    [408, 425, 429, 500, 502, 503, 504].includes(status) ||
    RETRYABLE_DATABASE_CODE.test(errorCode) || input.transient === true;
  if (!transient && !reasons.length) reasons.push("failure_not_classified_as_transient");
  if (attempt >= maxAttempts) reasons.push("retry_limit_reached");

  const retry = reasons.length === 0;
  let delayMs = 0;
  let retryAt = null;
  if (retry) {
    const exponential = Math.min(maxDelayMs, baseDelayMs * (2 ** Math.min(attempt - 1, 20)));
    const unit = stableHash(input.jobId ?? input.businessId ?? message) / 0xffffffff;
    const jitter = 1 - jitterRatio + unit * jitterRatio * 2;
    delayMs = Math.min(maxDelayMs, Math.round(exponential * jitter));
    if (Number.isFinite(retryAfterAt)) delayMs = Math.min(maxDelayMs, Math.max(delayMs, retryAfterAt - now));
    retryAt = new Date(now + delayMs).toISOString();
  }

  return {
    retry,
    status: retry ? "failed" : (input.cancelled === true ? "cancelled" : "failed"),
    attempt: Number.isInteger(attempt) ? attempt : null,
    maxAttempts,
    delayMs,
    retryAt,
    reasons,
    errorCode: errorCode && /^[A-Z0-9]{2,8}$/i.test(errorCode) ? errorCode : null,
    requiresSameJobId: true,
    preservesBusinessScope: true,
    createsCrmLead: false,
    sendsOutreach: false,
  };
}
