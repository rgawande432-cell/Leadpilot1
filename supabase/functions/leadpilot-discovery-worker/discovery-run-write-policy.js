/**
 * Verify a discovery-run state transition; Supabase updates can affect zero rows without an error.
 */
export function verifyDiscoveryRunWrite(result, expectedStatus) {
  if (result?.error) return { ok: false, reason: "database_update_error" };
  const row = result?.data && typeof result.data === "object" ? result.data : null;
  if (!row?.id) return { ok: false, reason: "updated_row_not_returned" };
  if (String(row.status || "") !== String(expectedStatus || "")) {
    return { ok: false, reason: "updated_status_mismatch" };
  }
  return { ok: true, reason: null };
}
