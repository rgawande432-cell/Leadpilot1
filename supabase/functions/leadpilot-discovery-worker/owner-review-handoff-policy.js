const ALLOWED_REVIEW_ROLES = new Set(["owner", "admin", "lead_manager"]);
function present(value) { return typeof value === "string" && value.trim().length > 0; }
/**
 * Pure hand-off contract between owner review and prospect promotion.
 * It never persists a lead, changes prospect state, or sends outreach.
 */
export function evaluateOwnerReviewHandoff(input = {}) {
 const reasons = [];
 const review = input.ownerReview || {};
 const promotion = input.promotion || {};
 const record = input.reviewRecord || {};
 const prospect = input.prospect || {};
 if (review.valid !== true) reasons.push("owner_review_not_valid");
 if (String(review.decision || "").toLowerCase() !== "approve") reasons.push("owner_review_not_approved");
 if (review.status !== "owner_approved_for_separate_crm_action") reasons.push("owner_review_status_invalid");
 if (promotion.eligible !== true) reasons.push("promotion_not_eligible");
 if (promotion.action !== "manual_owner_review_required") reasons.push("promotion_action_invalid");
 if (promotion.createsCrmLead !== false || promotion.sendsOutreach !== false) reasons.push("promotion_side_effect_contract_invalid");
 if (!present(record.reviewerId)) reasons.push("reviewer_identity_missing");
 if (!ALLOWED_REVIEW_ROLES.has(String(record.reviewerRole || "").trim().toLowerCase())) reasons.push("reviewer_role_invalid");
 if (!present(record.businessId) || String(record.businessId) !== String(prospect.businessId || "")) reasons.push("business_scope_mismatch");
 if (!present(record.prospectId) || String(record.prospectId) !== String(prospect.id || "")) reasons.push("prospect_scope_mismatch");
 const reviewedAt = Date.parse(String(record.reviewedAt || ""));
 const now = Number.isFinite(input.now) ? input.now : (Number.isFinite(Date.parse(String(input.now || ""))) ? Date.parse(String(input.now)) : Date.now());
 if (!Number.isFinite(reviewedAt) || reviewedAt > now) reasons.push("review_timestamp_invalid");
 if (record.consentRevoked === true || prospect.suppressed === true) reasons.push("contact_not_contactable");
 if (record.contactVerified !== true) reasons.push("contact_not_verified");
 if (record.buyerIntentHumanConfirmed !== true) reasons.push("buyer_intent_not_confirmed");
 if (record.consentGranted !== true) reasons.push("consent_not_granted");
 if (record.sourceEvidenceReviewed !== true) reasons.push("source_evidence_not_reviewed");
 const eligible = reasons.length === 0;
 return { eligible, status: eligible ? "eligible_for_separate_authorized_crm_transaction" : "handoff_blocked", reasons, createsCrmLead: false, sendsOutreach: false, persistsReview: false };
}