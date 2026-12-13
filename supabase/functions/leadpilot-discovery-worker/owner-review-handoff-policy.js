const ALLOWED_REVIEW_ROLES = new Set(["owner", "admin", "lead_manager"]);
const HANDOFF_POLICY_VERSION = "urbanleads-owner-review-handoff-v1";
function present(value) { return typeof value === "string" && value.trim().length > 0; }
/**
 * Pure fail-closed handoff contract. All linkage fields must agree; this helper
 * does not authenticate the caller, persist state, create CRM leads, or outreach.
 */
export function evaluateOwnerReviewHandoff(input = {}) {
 const reasons = [];
 const review = input.ownerReview || {}, promotion = input.promotion || {}, record = input.reviewRecord || {}, prospect = input.prospect || {};
 const now = Number.isFinite(input.now) ? input.now : (Number.isFinite(Date.parse(String(input.now || ""))) ? Date.parse(String(input.now)) : Date.now());
 const reviewedAt = Date.parse(String(record.reviewedAt || ""));
 const maxAge = Number.isFinite(input.maxReviewAgeMs) && input.maxReviewAgeMs >= 0 ? input.maxReviewAgeMs : 30 * 24 * 60 * 60 * 1000;
 if (review.valid !== true) reasons.push("owner_review_not_valid");
 if (String(review.decision || "").toLowerCase() !== "approve") reasons.push("owner_review_not_approved");
 if (review.status !== "owner_approved_for_separate_crm_action") reasons.push("owner_review_status_invalid");
 if (promotion.eligible !== true) reasons.push("promotion_not_eligible");
 if (promotion.action !== "manual_owner_review_required") reasons.push("promotion_action_invalid");
 if (promotion.createsCrmLead !== false || promotion.sendsOutreach !== false) reasons.push("promotion_side_effect_contract_invalid");
 if (!present(record.reviewerId)) reasons.push("reviewer_identity_missing");
 if (!ALLOWED_REVIEW_ROLES.has(String(record.reviewerRole || "").trim().toLowerCase())) reasons.push("reviewer_role_invalid");
 if (!present(prospect.businessId) || !present(record.businessId) || String(record.businessId) !== String(prospect.businessId)) reasons.push("business_scope_mismatch");
 if (!present(prospect.id) || !present(record.prospectId) || String(record.prospectId) !== String(prospect.id)) reasons.push("prospect_scope_mismatch");
 if (!present(record.reviewId) || !present(review.reviewId) || String(record.reviewId) !== String(review.reviewId)) reasons.push("review_record_link_mismatch");
 if (!present(record.reviewId) || String(promotion.reviewId || "") !== String(record.reviewId)) reasons.push("promotion_review_link_mismatch");
 if (String(review.businessId || "") !== String(prospect.businessId || "") || String(promotion.businessId || "") !== String(prospect.businessId || "")) reasons.push("review_business_link_mismatch");
 if (String(review.prospectId || "") !== String(prospect.id || "") || String(promotion.prospectId || "") !== String(prospect.id || "")) reasons.push("review_prospect_link_mismatch");
 if (String(promotion.policyVersion || "") !== HANDOFF_POLICY_VERSION) reasons.push("promotion_policy_version_mismatch");
 if (String(review.policyVersion || "") !== HANDOFF_POLICY_VERSION || String(record.policyVersion || "") !== HANDOFF_POLICY_VERSION) reasons.push("review_policy_version_mismatch");
 if (!present(input.idempotencyKey) || String(input.idempotencyKey).length < 16 || String(input.idempotencyKey).length > 200) reasons.push("handoff_idempotency_key_invalid");
 if (!Number.isFinite(reviewedAt) || reviewedAt > now) reasons.push("review_timestamp_invalid");
 if (Number.isFinite(reviewedAt) && now - reviewedAt > maxAge) reasons.push("owner_review_stale");
 if (record.consentRevoked === true || prospect.suppressed === true) reasons.push("contact_not_contactable");
 if (record.contactVerified !== true) reasons.push("contact_not_verified");
 if (record.buyerIntentHumanConfirmed !== true) reasons.push("buyer_intent_not_confirmed");
 if (record.consentGranted !== true) reasons.push("consent_not_granted");
 if (record.sourceEvidenceReviewed !== true) reasons.push("source_evidence_not_reviewed");
 const eligible = reasons.length === 0;
 return { eligible, status: eligible ? "eligible_for_separate_authorized_crm_transaction" : "handoff_blocked", policyVersion: HANDOFF_POLICY_VERSION, reasons, createsCrmLead: false, sendsOutreach: false, persistsReview: false };
}