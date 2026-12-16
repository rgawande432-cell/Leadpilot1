const ALLOWED_STAGES = new Set([
  "run_completion",
  "run_failure_mark",
  "job_completion",
  "job_retry_schedule",
]);

/**
 * Convert a Supabase write result into a low-PII persistence diagnostic.
 * Error messages are intentionally omitted because database errors can contain
 * schema details or user-provided values.
 */
export function summarizePersistenceFailure(stage, result) {
  if (!ALLOWED_STAGES.has(stage)) return null;
  const error = result && typeof result === "object" ? result.error : null;
  if (!error) return null;

  const rawCode = typeof error.code === "string" ? error.code : "";
  const code = /^[A-Z0-9_]{1,32}$/.test(rawCode) ? rawCode : "DATABASE_WRITE_FAILED";
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599
    ? error.status
    : null;

  return { stage, code, status };
}

/** Keep only bounded, allow-listed persistence failures for the worker response. */
export function buildPersistenceFailureDiagnostics(entries = []) {
  if (!Array.isArray(entries)) return [];
  const output = [];
  const seen = new Set();

  for (const entry of entries) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const failure = summarizePersistenceFailure(entry.stage, { error: entry.error });
    if (!failure) continue;
    const key = failure.stage + ":" + failure.code + ":" + String(failure.status || "");
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(failure);
    if (output.length >= 5) break;
  }
  return output;
}
