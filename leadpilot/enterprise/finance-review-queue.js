/**
 * Deterministic finance review queue projection.
 * Input records must already be tenant-filtered by a trusted server query.
 * This module does not fetch data, persist state, or authorize actions.
 */
const dateValue = value => {
  const time = Date.parse(String(value ?? ""));
  return Number.isFinite(time) ? time : null;
};
const PRIORITY = { high: 0, review: 1, clear: 2 };
export function buildFinanceReviewQueue(records = [], options = {}) {
  if (!Array.isArray(records)) return { ok: false, error: "records_must_be_array" };
  const limit = Math.min(500, Math.max(1, Number.isInteger(options.limit) ? options.limit : 100));
  const now = dateValue(options.now || new Date().toISOString());
  if (now === null) return { ok: false, error: "valid_now_required" };
  const active = records.filter(row => row && !["approved", "rejected", "paid", "cancelled"].includes(String(row.reviewStatus || row.status || "").toLowerCase()));
  const items = active.map(row => {
    const due = dateValue(row.dueDate || row.due_date);
    const flags = Array.isArray(row.flags) ? row.flags : [];
    const severity = flags.some(f => f?.severity === "high") ? "high" : flags.length ? "review" : "clear";
    const overdue = due !== null && due < now;
    return {
      invoiceId: String(row.invoiceId || row.id || ""),
      businessId: String(row.businessId || row.business_id || ""),
      vendorName: String(row.vendorName || row.vendor_name || "").slice(0, 200),
      invoiceNumber: String(row.invoiceNumber || row.invoice_number || "").slice(0, 120),
      reviewStatus: String(row.reviewStatus || row.status || "imported"),
      severity,
      overdue,
      dueAt: due === null ? null : new Date(due).toISOString(),
      flagCount: flags.length,
      flags: flags.slice(0, 20).map(f => ({ code: String(f?.code || "unknown").slice(0, 80), severity: String(f?.severity || "review"), evidence: String(f?.evidence || "").slice(0, 300) }))
    };
  });
  items.sort((a, b) => Number(b.overdue) - Number(a.overdue) || PRIORITY[a.severity] - PRIORITY[b.severity] || (dateValue(a.dueAt) ?? Infinity) - (dateValue(b.dueAt) ?? Infinity) || a.invoiceId.localeCompare(b.invoiceId));
  const counts = { total: items.length, overdue: items.filter(x => x.overdue).length, highRisk: items.filter(x => x.severity === "high").length, needsReview: items.filter(x => x.severity !== "clear").length };
  return { ok: true, counts, items: items.slice(0, limit), truncated: items.length > limit, generatedAt: new Date(now).toISOString(), paymentAction: "none" };
}
