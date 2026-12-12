const ALLOWED_VERIFICATION_METHODS = new Set(["phone_call", "email_reply", "customer_form", "other"]);
const ALLOWED_OUTREACH_CHANNELS = new Set(["phone", "email", "whatsapp"]);

/**
 * Pure safety gate for any future prospect-to-CRM promotion.
 * It checks evidence/status metadata only; it never creates a lead or sends outreach.
 */
export function evaluateProspectPromotion(input = {}) {
  const reasons = [];
  const status = String(input.status ?? "").trim().toLowerCase();
  const method = String(input.contactVerificationMethod ?? "").trim().toLowerCase();
  const verifiedAt = Date.parse(String(input.contactVerifiedAt ?? ""));
  const intentEvidence = String(input.buyerIntentEvidenceUrl ?? "").trim();
  const contactEvidence = String(input.contactEvidenceUrl ?? "").trim();
  const consentStatus = String(input.consentStatus ?? "").trim().toLowerCase();
  const consentAt = Date.parse(String(input.consentCapturedAt ?? ""));
  const consentEvidence = String(input.consentEvidenceUrl ?? "").trim();
  const channel = String(input.outreachChannel ?? "").trim().toLowerCase();

  if (status !== "contact_verified") reasons.push("contact_not_verified");
  if (!ALLOWED_VERIFICATION_METHODS.has(method)) reasons.push("verification_method_missing_or_invalid");
  if (!Number.isFinite(verifiedAt) || verifiedAt > Date.now()) reasons.push("contact_verification_timestamp_invalid");
  if (!contactEvidence) reasons.push("contact_evidence_url_missing");
  if (!intentEvidence) reasons.push("buyer_intent_evidence_url_missing");
  if (input.buyerIntentConfirmed !== true) reasons.push("buyer_intent_not_human_confirmed");
  if (consentStatus !== "granted") reasons.push("explicit_consent_not_granted");
  if (!Number.isFinite(consentAt) || consentAt > Date.now()) reasons.push("consent_timestamp_invalid");
  if (!consentEvidence) reasons.push("consent_evidence_url_missing");
  if (!ALLOWED_OUTREACH_CHANNELS.has(channel)) reasons.push("outreach_channel_missing_or_invalid");

  return {
    eligible: reasons.length === 0,
    reasons,
    action: "manual_owner_review_required",
    createsCrmLead: false,
    sendsOutreach: false,
  };
}
