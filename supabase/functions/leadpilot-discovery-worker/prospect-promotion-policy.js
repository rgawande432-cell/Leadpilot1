const ALLOWED_VERIFICATION_METHODS = new Set(["phone_call", "email_reply", "customer_form", "other"]);
const ALLOWED_OUTREACH_CHANNELS = new Set(["phone", "email", "whatsapp"]);

function isEvidenceUrl(value) {
  try {
    const url = new URL(String(value ?? "").trim());
    return url.protocol === "https:" && Boolean(url.hostname.includes(".")) &&
      !url.username && !url.password && !["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  } catch {
    return false;
  }
}

/**
 * Pure safety gate for any future prospect-to-CRM promotion.
 * It checks evidence/status metadata only; it never creates a lead or sends outreach.
 */
export function evaluateProspectPromotion(input = {}) {
  const reasons = [];
  const now = Number.isFinite(Date.parse(String(input.now ?? ""))) ? Date.parse(String(input.now)) :
    (Number.isFinite(input.now) ? input.now : Date.now());
  const status = String(input.status ?? "").trim().toLowerCase();
  const method = String(input.contactVerificationMethod ?? "").trim().toLowerCase();
  const verifiedAt = Date.parse(String(input.contactVerifiedAt ?? ""));
  const intentEvidence = input.buyerIntentEvidenceUrl;
  const contactEvidence = input.contactEvidenceUrl;
  const consentStatus = String(input.consentStatus ?? "").trim().toLowerCase();
  const consentAt = Date.parse(String(input.consentCapturedAt ?? ""));
  const consentEvidence = input.consentEvidenceUrl;
  const channel = String(input.outreachChannel ?? "").trim().toLowerCase();
  const consentChannel = String(input.consentChannel ?? "").trim().toLowerCase();
  const consentPurpose = String(input.consentPurpose ?? "").trim().toLowerCase();
  const revokedAt = input.consentRevokedAt == null || input.consentRevokedAt === "" ? NaN : Date.parse(String(input.consentRevokedAt));

  if (status !== "contact_verified") reasons.push("contact_not_verified");
  if (!ALLOWED_VERIFICATION_METHODS.has(method)) reasons.push("verification_method_missing_or_invalid");
  if (!Number.isFinite(verifiedAt) || verifiedAt > now) reasons.push("contact_verification_timestamp_invalid");
  if (!isEvidenceUrl(contactEvidence)) reasons.push("contact_evidence_url_missing_or_invalid");
  if (!isEvidenceUrl(intentEvidence)) reasons.push("buyer_intent_evidence_url_missing_or_invalid");
  if (input.buyerIntentConfirmed !== true) reasons.push("buyer_intent_not_human_confirmed");
  if (consentStatus !== "granted") reasons.push("explicit_consent_not_granted");
  if (Number.isFinite(revokedAt) && revokedAt <= now) reasons.push("consent_revoked");
  if (consentStatus === "revoked") reasons.push("consent_revoked");
  if (input.suppressed === true) reasons.push("contact_suppressed");
  if (consentPurpose !== "buyer_enquiry_follow_up") reasons.push("consent_purpose_missing_or_invalid");
  if (!Number.isFinite(consentAt) || consentAt > now || (Number.isFinite(verifiedAt) && consentAt < verifiedAt)) {
    reasons.push("consent_timestamp_invalid_or_before_contact_verification");
  }
  if (!isEvidenceUrl(consentEvidence)) reasons.push("consent_evidence_url_missing_or_invalid");
  if (!ALLOWED_OUTREACH_CHANNELS.has(channel)) reasons.push("outreach_channel_missing_or_invalid");
  if (consentChannel !== channel) reasons.push("consent_channel_mismatch");

  return {
    eligible: reasons.length === 0,
    reasons,
    action: "manual_owner_review_required",
    createsCrmLead: false,
    sendsOutreach: false,
  };
}
