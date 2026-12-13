/**
 * Explain why a public post did not pass the strict buyer-prospect gate.
 * Diagnostics never change qualification; time is injectable for deterministic tests.
 */
export function qualificationRejectionReasons({ item, heuristic, score, aiItem, now = Date.now() }) {
  const reasons = [];
  if (["gdelt", "google_news_rss", "bing_news_rss"].includes(String(item?.provider || ""))) reasons.push("news_provider_not_allowed");
  if (heuristic?.competitor) reasons.push("competitor_or_directory");
  if (heuristic?.editorial) reasons.push("editorial_or_research_content");
  if (heuristic?.sellerPromotion) reasons.push("seller_promotion");
  if (heuristic?.procurement) reasons.push("labour_or_tender_procurement");
  if (heuristic?.buyerRole !== "customer_or_buyer") reasons.push("not_identified_as_customer");
  if (heuristic?.hasDirectIntent === false) reasons.push("no_direct_buyer_intent_evidence");
  if (!["explicit", "question"].includes(heuristic?.intent)) reasons.push("no_explicit_buyer_intent");
  if (aiItem && aiItem.intent_type === "research") reasons.push("ai_classified_as_research");
  if (!Number.isFinite(Number(score)) || Number(score) < 70) reasons.push("score_below_70");
  if (!Array.isArray(heuristic?.matched) || heuristic.matched.length === 0) reasons.push("no_business_term_match");
  if (!heuristic?.fresh) {
    const rawDate = item?.published_at ?? item?.publishedDate ?? item?.date;
    const publicationDate = typeof rawDate === "string" ? rawDate.trim() : "";
    const publicationTime = publicationDate ? Date.parse(publicationDate) : NaN;
    if (!publicationDate) reasons.push("missing_publication_date");
    else if (!Number.isFinite(publicationTime)) reasons.push("invalid_publication_date");
    else if (publicationTime > now) reasons.push("future_publication_date");
    else reasons.push("stale_publication_date");
    reasons.push("missing_or_stale_publication_date");
  }
  if (!heuristic?.areaMatch) reasons.push("target_area_not_matched");
  return [...new Set(reasons)];
}