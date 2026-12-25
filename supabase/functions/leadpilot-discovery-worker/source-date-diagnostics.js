export function summarizeSourceDates(items = [], now = Date.now(), freshnessWindowMs = 21 * 86400000) {
  const makeCounts = () => ({ total: 0, fresh: 0, missing: 0, invalid: 0, future: 0, stale: 0 });
  const totals = makeCounts();
  const byProvider = {};

  for (const item of Array.isArray(items) ? items : []) {
    const provider = String(item?.provider || "unknown").slice(0, 80);
    const dateValues = [item?.date, item?.published_at, item?.publishedAt, item?.publishedDate];
    const suppliedDates = dateValues.filter((value) => value !== null && value !== undefined && value !== "");
    const validDate = dateValues.find((value) => typeof value === "string" && value.trim() && Number.isFinite(Date.parse(value.trim())));
    const dateValue = typeof validDate === "string" ? validDate.trim() : "";
    const parsed = dateValue ? Date.parse(dateValue) : NaN;
    const counts = byProvider[provider] || (byProvider[provider] = makeCounts());
    totals.total += 1;
    counts.total += 1;

    let bucket;
    if (!suppliedDates.length) bucket = "missing";
    else if (!dateValue) bucket = "invalid";
    else if (parsed > now) bucket = "future";
    else if (now - parsed > freshnessWindowMs) bucket = "stale";
    else bucket = "fresh";

    totals[bucket] += 1;
    counts[bucket] += 1;
  }

  return { ...totals, by_provider: byProvider };
}
