/**
 * Explain why a public post did not pass the strict buyer-prospect gate.
 * These diagnostics never change qualification; they make rejection reasons auditable.
 */
export function qualificationRejectionReasons({ item, heuristic, score, aiItem }) {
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
  // The optional AI classifier must use the documented schema. An unknown label
  // is not evidence of buyer intent and must never silently pass the gate.
  if (aiItem && !["explicit", "question", "research"].includes(String(aiItem.intent_type || "").toLowerCase())) {
    reasons.push("ai_intent_type_invalid");
  }
  if (Number(score) < 70) reasons.push("score_below_70");
  if (!Array.isArray(heuristic?.matched) || heuristic.matched.length === 0) reasons.push("no_business_term_match");
  if (!heuristic?.fresh) reasons.push("missing_or_stale_publication_date");
  if (!heuristic?.areaMatch) reasons.push("target_area_not_matched");
  return [...new Set(reasons)];
}
