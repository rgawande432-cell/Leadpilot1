/**
 * Supabase update() without select() can succeed with zero affected rows.
 * Require a returned row and the expected state before reporting queue progress.
 */
export function verifyDiscoveryJobQueueWrite(result, expectedStatus) {
  if (result?.error) return { ok: false, reason: "database_update_error" };
  const row = result?.data && typeof result.data === "object" ? result.data : null;
  if (!row?.id) return { ok: false, reason: "updated_row_not_returned" };
  if (String(row.status || "") !== String(expectedStatus || "")) {
    return { ok: false, reason: "updated_status_mismatch" };
  }
  return { ok: true, reason: null };
}
