export function summarizeSourceDates(items = [], now = Date.now(), freshnessWindowMs = 21 * 86400000) {
  const makeCounts = () => ({ total: 0, fresh: 0, missing: 0, invalid: 0, future: 0, stale: 0 });
  const totals = makeCounts();
  const byProvider = {};

  for (const item of Array.isArray(items) ? items : []) {
    const provider = String(item?.provider || "unknown").slice(0, 80);
    const dateValue = String(item?.date || "").trim();
    const parsed = dateValue ? Date.parse(dateValue) : NaN;
    const counts = byProvider[provider] || (byProvider[provider] = makeCounts());
    totals.total += 1;
    counts.total += 1;

    let bucket;
    if (!dateValue) bucket = "missing";
    else if (!Number.isFinite(parsed)) bucket = "invalid";
    else if (parsed > now) bucket = "future";
    else if (now - parsed > freshnessWindowMs) bucket = "stale";
    else bucket = "fresh";

    totals[bucket] += 1;
    counts[bucket] += 1;
  }

  return { ...totals, by_provider: byProvider };
}
