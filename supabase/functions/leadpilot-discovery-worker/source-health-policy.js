const DEFAULT_FAILURE_THRESHOLD = 2;
const DEFAULT_COOLDOWN_MS = 30 * 60 * 1000;
const MAX_COOLDOWN_MS = 6 * 60 * 60 * 1000;

function safeCount(value) {
  const count = Number(value);
  return Number.isSafeInteger(count) && count >= 0 ? count : 0;
}

/**
 * Exponential provider cooldown. Two consecutive failures start at 30 minutes;
 * repeated failures extend the pause up to six hours. Invalid/future timestamps
 * never suppress a provider indefinitely.
 */
export function sourceCooldownMs(consecutiveFailures, threshold = DEFAULT_FAILURE_THRESHOLD, baseMs = DEFAULT_COOLDOWN_MS, maxMs = MAX_COOLDOWN_MS) {
  const failures = safeCount(consecutiveFailures);
  const minimum = Math.max(1, safeCount(threshold) || DEFAULT_FAILURE_THRESHOLD);
  const base = Number.isFinite(Number(baseMs)) && Number(baseMs) > 0 ? Number(baseMs) : DEFAULT_COOLDOWN_MS;
  const cap = Number.isFinite(Number(maxMs)) && Number(maxMs) >= base ? Number(maxMs) : MAX_COOLDOWN_MS;
  if (failures < minimum) return 0;
  const exponent = Math.min(20, failures - minimum);
  return Math.min(cap, base * (2 ** exponent));
}

export function isSourceCoolingDown(health, now = Date.now(), threshold = DEFAULT_FAILURE_THRESHOLD, cooldownMs = DEFAULT_COOLDOWN_MS) {
  if (!health || health.status !== "failed") return false;
  const failures = safeCount(health.consecutive_failures);
  const duration = sourceCooldownMs(failures, threshold, cooldownMs, MAX_COOLDOWN_MS);
  if (!duration) return false;
  const checked = Date.parse(health.last_checked_at || "");
  const current = Number(now);
  if (!Number.isFinite(checked) || !Number.isFinite(current) || checked > current) return false;
  const elapsed = current - checked;
  return elapsed >= 0 && elapsed < duration;
}

export function sourceRunStatus(enabled, successes, failures, coolingDown = false, approvedPostCount = null) {
  if (!enabled) return "disabled";
  const successCount = safeCount(successes);
  const failureCount = safeCount(failures);
  const postCount = approvedPostCount === null || approvedPostCount === undefined ? null : safeCount(approvedPostCount);
  if (coolingDown && successCount === 0) return "not_connected";
  if (successCount > 0) {
    // An HTTP 200 is only transport health. A provider returning no approved
    // customer-authored post URLs is connected but not useful for discovery.
    if (postCount === 0) return "degraded";
    return failureCount > 0 ? "degraded" : "healthy";
  }
  return failureCount > 0 ? "failed" : "not_connected";
}

export function evaluateSourceHealth(health, now = Date.now()) {
  const failures = safeCount(health?.consecutive_failures);
  const coolingDown = isSourceCoolingDown(health, now);
  const cooldownMs = sourceCooldownMs(failures);
  const checked = Date.parse(health?.last_checked_at || "");
  const elapsed = Number.isFinite(checked) && Number(now) >= checked ? Number(now) - checked : null;
  return {
    status: typeof health?.status === "string" ? health.status : "unknown",
    consecutiveFailures: failures,
    coolingDown,
    cooldownMs,
    remainingCooldownMs: coolingDown && elapsed !== null ? Math.max(0, cooldownMs - elapsed) : 0,
    lastCheckedValid: Number.isFinite(checked) && checked <= Number(now),
  };
}
