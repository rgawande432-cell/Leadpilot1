/**
 * Converts a stale-recovery RPC failure into a safe, stable HTTP payload.
 * Never forwards PostgREST/Postgres messages, hints, details, or arbitrary fields.
 */
export function buildStaleRecoveryFailure(error) {
  const candidate = error && typeof error === "object" && !Array.isArray(error) ? error : {};
  const code = typeof candidate.code === "string" ? candidate.code : "";
  const message = typeof candidate.message === "string" ? candidate.message : "";
  const missingRpc =
    code === "42883" ||
    code === "PGRST202" ||
    /function[^\n]*(does not exist|not found)|could not find the function/i.test(message);
  const permissionDenied = code === "42501";

  if (missingRpc) {
    return { error: "Worker dependency unavailable", code: "STALE_RECOVERY_RPC_UNAVAILABLE", retryable: false };
  }
  if (permissionDenied) {
    return { error: "Worker dependency permission is not configured", code: "STALE_RECOVERY_PERMISSION_DENIED", retryable: false };
  }
  return { error: "Stale discovery recovery failed", code: "STALE_RECOVERY_FAILED", retryable: true };
}
