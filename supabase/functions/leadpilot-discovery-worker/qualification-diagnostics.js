/**
 * Explain why a public post did not pass the strict buyer-prospect gate.
 * Diagnostics never change qualification; time is injectable for deterministic tests.
 */
export function qualificationRejectionReasons({ item, heuristic, score, aiItem, locationEvidence, now = Date.now() }) {
  const reasons = [];
  if (["gdelt", "google_news_rss", "bing_news_rss"].includes(String(item?.provider || ""))) reasons.push("news_provider_not_allowed");
  if (heuristic?.competitor) reasons.push("competitor_or_directory");
  if (heuristic?.editorial) reasons.push("editorial_or_research_content");
  if (heuristic?.sellerPromotion) reasons.push("seller_promotion");
  if (heuristic?.procurement) reasons.push("labour_or_tender_procurement");
  if (heuristic?.b2bProcurement) reasons.push("b2b_supplier_procurement");
  if (heuristic?.b2bServiceProcurement) reasons.push("b2b_service_procurement");
  if (heuristic?.buyerRole !== "customer_or_buyer") reasons.push("not_identified_as_customer");
  if (heuristic?.hasDirectIntent === false) reasons.push("no_direct_buyer_intent_evidence");
  if (!["explicit", "question"].includes(heuristic?.intent)) reasons.push("no_explicit_buyer_intent");
  if (aiItem && aiItem.intent_type === "research") reasons.push("ai_classified_as_research");
  if (aiItem && !["explicit", "question", "research"].includes(String(aiItem.intent_type || "").toLowerCase())) reasons.push("ai_intent_type_invalid");
  if (!Number.isFinite(Number(score)) || Number(score) < 70) reasons.push("score_below_70");
  if (!Array.isArray(heuristic?.matched) || heuristic.matched.length === 0) reasons.push("no_business_term_match");
  if (!heuristic?.fresh) {
    const dateValues = [item?.published_at, item?.publishedAt, item?.publishedDate, item?.date];
    const suppliedDates = dateValues.filter((value) => value !== null && value !== undefined && (typeof value !== "string" || value.trim() !== ""));
    const validDate = dateValues.find((value) => typeof value === "string" && value.trim() && Number.isFinite(Date.parse(value.trim())));
    const publicationDate = typeof validDate === "string" ? validDate.trim() : "";
    const publicationTime = publicationDate ? Date.parse(publicationDate) : NaN;
    if (!suppliedDates.length) reasons.push("missing_publication_date");
    else if (!publicationDate) reasons.push("invalid_publication_date");
    else if (publicationTime > now) reasons.push("future_publication_date");
    else reasons.push("stale_publication_date");
    reasons.push("missing_or_stale_publication_date");
  }
  if (!heuristic?.areaMatch) reasons.push("target_area_not_matched");
  if (locationEvidence && locationEvidence.required === true && locationEvidence.matched !== true) reasons.push("source_location_not_found");
  return [...new Set(reasons)];
}