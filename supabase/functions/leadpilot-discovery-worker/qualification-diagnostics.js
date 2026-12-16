/**
 * Explain why a public post did not pass the strict buyer-prospect gate.
 * Diagnostics never change qualification; time is injectable for deterministic tests.
 */
export function qualificationRejectionReasons(input = {}) {
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const { item, heuristic, score, aiItem, now = Date.now() } = source;
  const reasons = [];
  const sourceItem = item && typeof item === "object" && !Array.isArray(item) ? item : null;
  const evidence = heuristic && typeof heuristic === "object" && !Array.isArray(heuristic) ? heuristic : null;
  if (!sourceItem) reasons.push("source_item_missing");
  if (!evidence) reasons.push("heuristic_missing");
  if (["gdelt", "google_news_rss", "bing_news_rss"].includes(String(sourceItem?.provider || ""))) reasons.push("news_provider_not_allowed");
  if (evidence?.competitor) reasons.push("competitor_or_directory");
  if (evidence?.editorial) reasons.push("editorial_or_research_content");
  if (evidence?.sellerPromotion) reasons.push("seller_promotion");
  if (evidence?.procurement) reasons.push("labour_or_tender_procurement");
  if (evidence?.buyerRole !== "customer_or_buyer") reasons.push("not_identified_as_customer");
  if (evidence?.hasDirectIntent === false) reasons.push("no_direct_buyer_intent_evidence");
  if (!["explicit", "question"].includes(evidence?.intent)) reasons.push("no_explicit_buyer_intent");
  if (aiItem && aiItem.intent_type === "research") reasons.push("ai_classified_as_research");
  if (!Number.isFinite(Number(score)) || Number(score) < 70) reasons.push("score_below_70");
  if (!Array.isArray(evidence?.matched) || evidence.matched.length === 0) reasons.push("no_business_term_match");
  if (!evidence?.fresh) {
    const dateValues = [sourceItem?.published_at, sourceItem?.publishedDate, sourceItem?.date];
    const suppliedDates = dateValues.filter((value) => value !== null && value !== undefined && value !== "");
    const validDate = dateValues.find((value) => typeof value === "string" && value.trim() && Number.isFinite(Date.parse(value.trim())));
    const publicationDate = typeof validDate === "string" ? validDate.trim() : "";
    const publicationTime = publicationDate ? Date.parse(publicationDate) : NaN;
    const nowTime = typeof now === "number" ? now : Date.parse(now);
    if (!Number.isFinite(nowTime)) reasons.push("qualification_clock_invalid");
    if (!suppliedDates.length) reasons.push("missing_publication_date");
    else if (!publicationDate) reasons.push("invalid_publication_date");
    else if (Number.isFinite(nowTime) && publicationTime > nowTime) reasons.push("future_publication_date");
    else if (Number.isFinite(nowTime)) reasons.push("stale_publication_date");
    reasons.push("missing_or_stale_publication_date");
  }
  if (!evidence?.areaMatch) reasons.push("target_area_not_matched");
  return [...new Set(reasons)];
}

/**
 * Build a privacy-minimized rejection sample for run diagnostics.
 * Never includes post text, title, full URL, query parameters, or contact details.
 */
export function buildQualificationRejectionSample(input = {}) {
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const item = source.item && typeof source.item === "object" && !Array.isArray(source.item) ? source.item : {};
  const provider = String(item.provider || "unknown").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 48) || "unknown";
  let host = "unknown";
  try {
    const parsed = new URL(String(item.url || ""));
    host = parsed.protocol === "https:" ? parsed.hostname.toLowerCase().replace(/^www\./, "").slice(0, 120) : "invalid_url";
  } catch {
    host = "invalid_url";
  }
  const dateValue = [item.published_at, item.publishedDate, item.date].find(value => typeof value === "string" && value.trim());
  const parsedDate = dateValue ? Date.parse(dateValue) : NaN;
  const reasonCodes = Array.isArray(source.reasons)
    ? [...new Set(source.reasons.filter(value => typeof value === "string" && /^[a-z0-9_]{1,64}$/.test(value)))].slice(0, 20)
    : [];
  return {
    provider,
    source_host: host,
    publication_date: Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : null,
    reason_codes: reasonCodes,
  };
}
