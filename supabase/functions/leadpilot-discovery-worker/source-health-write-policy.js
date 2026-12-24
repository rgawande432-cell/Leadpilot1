/**
 * Persist source-health state without hiding database failures.
 * A failed read/write must remain observable to the caller.
 */
export async function persistSourceHealth(admin, businessId, sourceKey, status, notes, now = new Date().toISOString()) {
  const old = await admin.from("ai_discovery_source_health")
    .select("consecutive_failures,last_success_at")
    .eq("business_id", businessId)
    .eq("source_key", sourceKey)
    .maybeSingle();
  if (old.error) throw new Error("source_health_read_failed");

  const successful = status === "healthy" || status === "degraded";
  const payload = {
    business_id: businessId,
    source_key: sourceKey,
    last_checked_at: now,
    last_success_at: successful ? now : old.data?.last_success_at || null,
    consecutive_failures: status === "failed" ? Number(old.data?.consecutive_failures || 0) + 1 : 0,
    status,
    notes: String(notes || "").slice(0, 1000),
  };
  const saved = await admin.from("ai_discovery_source_health")
    .upsert(payload, { onConflict: "business_id,source_key" });
  if (saved.error) throw new Error("source_health_write_failed");
  return payload;
}
