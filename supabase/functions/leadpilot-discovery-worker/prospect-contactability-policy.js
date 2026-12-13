const METHODS = new Set(["phone_call", "email_reply", "customer_form", "other"]);
const CHANNELS = new Set(["phone", "email", "whatsapp"]);
const CONTACT_EVIDENCE_TYPES = new Set(["source_post", "customer_form", "verified_call", "email_reply"]);

function validHttpsEvidence(value) {
  try {
    const url = new URL(String(value ?? "").trim());
    return url.protocol === "https:" && url.hostname.includes(".") &&
      !url.username && !url.password &&
      !["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  } catch {
    return false;
  }
}

function timestamp(value) {
  if (value == null || value === "") return NaN;
  return Date.parse(String(value));
}

/**
 * Independent contactability preflight. This evaluates evidence metadata only:
 * it never extracts contact details, creates CRM leads, or sends messages.
 */
export function evaluateProspectContactability(input = {}) {
  const reasons = [];
  const nowValue = input.now == null ? Date.now() : input.now;
  const now = Number.isFinite(nowValue) ? nowValue : Date.parse(String(nowValue));
  const verifiedAt = timestamp(input.contactVerifiedAt);
  const consentAt = timestamp(input.consentCapturedAt);
  const expiresAt = input.consentExpiresAt == null || input.consentExpiresAt === ""
    ? NaN : timestamp(input.consentExpiresAt);
  const revokedAt = input.consentRevokedAt == null || input.consentRevokedAt === ""
    ? NaN : timestamp(input.consentRevokedAt);
  const method = String(input.contactVerificationMethod ?? "").trim().toLowerCase();
  const channel = String(input.requestedChannel ?? "").trim().toLowerCase();
  const consentChannel = String(input.consentChannel ?? "").trim().toLowerCase();
  const purpose = String(input.consentPurpose ?? "").trim().toLowerCase();
  const evidenceType = String(input.contactEvidenceType ?? "").trim().toLowerCase();

  if (input.status !== "contact_verified") reasons.push("contact_not_verified");
  if (input.ownerVerified !== true) reasons.push("owner_verification_missing");
  if (!METHODS.has(method)) reasons.push("verification_method_invalid");
  if (!Number.isFinite(verifiedAt)) reasons.push("contact_verification_timestamp_missing_or_invalid");
  if (Number.isFinite(verifiedAt) && Number.isFinite(now) && verifiedAt > now) reasons.push("contact_verification_in_future");
  if (input.buyerIntentConfirmed !== true) reasons.push("buyer_intent_not_confirmed");
  if (!validHttpsEvidence(input.buyerIntentEvidenceUrl)) reasons.push("buyer_intent_evidence_invalid");
  if (input.consentStatus !== "granted") reasons.push("consent_not_granted");
  if (purpose !== "buyer_enquiry_follow_up") reasons.push("consent_purpose_invalid");
  if (!CHANNELS.has(channel)) reasons.push("requested_channel_invalid");
  if (!CHANNELS.has(consentChannel)) reasons.push("consent_channel_invalid");
  if (CHANNELS.has(channel) && consentChannel !== channel) reasons.push("channel_not_covered_by_consent");
  if (!validHttpsEvidence(input.consentEvidenceUrl)) reasons.push("consent_evidence_invalid");
  if (!Number.isFinite(consentAt)) reasons.push("consent_timestamp_missing_or_invalid");
  if (Number.isFinite(consentAt) && Number.isFinite(now) && consentAt > now) reasons.push("consent_in_future");
  if (Number.isFinite(verifiedAt) && Number.isFinite(consentAt) && consentAt < verifiedAt) reasons.push("consent_predates_contact_verification");
  if (input.consentStatus === "revoked" || Number.isFinite(revokedAt)) reasons.push("consent_revoked");
  if (input.optedOut === true) reasons.push("contact_opted_out");
  if (input.suppressed === true) reasons.push("contact_suppressed");
  if (Number.isFinite(expiresAt) && Number.isFinite(now) && expiresAt <= now) reasons.push("consent_expired");
  if (Number.isFinite(expiresAt) && Number.isFinite(consentAt) && expiresAt <= consentAt) reasons.push("consent_expiry_not_after_capture");
  if (!CONTACT_EVIDENCE_TYPES.has(evidenceType)) reasons.push("contact_evidence_type_invalid");
  if (input.contactManuallyProvided !== true) reasons.push("contact_not_manually_provided");
  if (input.contactInferred === true) reasons.push("inferred_contact_rejected");
  if (!validHttpsEvidence(input.contactEvidenceUrl)) reasons.push("contact_evidence_invalid");
  if (input.humanReviewApproved !== true) reasons.push("human_review_not_approved");

  return {
    eligibleForContactabilityReview: reasons.length === 0,
    reasons,
    nextAction: "manual_owner_review_required",
    createsCrmLead: false,
    sendsOutreach: false,
    extractsOrStoresContactDetails: false,
  };
}
