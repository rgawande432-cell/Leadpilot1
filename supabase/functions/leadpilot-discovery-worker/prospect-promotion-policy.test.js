import { evaluateProspectPromotion } from "./prospect-promotion-policy.js";

const valid = () => ({
  status: "contact_verified",
  contactVerificationMethod: "phone_call",
  contactVerifiedAt: "2026-12-12T10:00:00.000Z",
  contactEvidenceUrl: "https://example.com/source-contact-evidence",
  buyerIntentEvidenceUrl: "https://example.com/source-buyer-request",
  buyerIntentConfirmed: true,
  consentStatus: "granted",
  consentCapturedAt: "2026-12-12T10:05:00.000Z",
  consentEvidenceUrl: "https://example.com/consent-record",
  outreachChannel: "phone",
});

Deno.test("allows only a fully evidenced prospect through the eligibility gate", () => {
  const result = evaluateProspectPromotion(valid());
  if (!result.eligible || result.reasons.length) throw new Error("Complete evidence should pass the eligibility gate");
  if (result.createsCrmLead || result.sendsOutreach) throw new Error("Policy evaluation must not create leads or send outreach");
});

Deno.test("blocks contact verification without separately confirmed buyer intent", () => {
  const input = valid();
  input.buyerIntentConfirmed = false;
  const result = evaluateProspectPromotion(input);
  if (result.eligible || !result.reasons.includes("buyer_intent_not_human_confirmed")) throw new Error("Buyer intent must be separately human-confirmed");
});

Deno.test("blocks prospects without explicit consent and channel-specific eligibility", () => {
  const input = valid();
  input.consentStatus = "unknown";
  input.outreachChannel = "";
  const result = evaluateProspectPromotion(input);
  if (result.eligible || !result.reasons.includes("explicit_consent_not_granted") || !result.reasons.includes("outreach_channel_missing_or_invalid")) {
    throw new Error("Missing consent or outreach channel must block eligibility");
  }
});

Deno.test("blocks missing evidence URLs and invalid timestamps", () => {
  const input = valid();
  input.contactEvidenceUrl = "";
  input.consentEvidenceUrl = "";
  input.contactVerifiedAt = "not-a-date";
  input.consentCapturedAt = "";
  const result = evaluateProspectPromotion(input);
  for (const reason of ["contact_evidence_url_missing", "consent_evidence_url_missing", "contact_verification_timestamp_invalid", "consent_timestamp_invalid"]) {
    if (!result.reasons.includes(reason)) throw new Error("Missing expected rejection reason: " + reason);
  }
});

Deno.test("blocks inferred or unsupported verification methods", () => {
  const input = valid();
  input.contactVerificationMethod = "ai_inferred";
  const result = evaluateProspectPromotion(input);
  if (result.eligible || !result.reasons.includes("verification_method_missing_or_invalid")) throw new Error("Unsupported verification method accepted");
});

Deno.test("never marks promotion as automatic even when all checks pass", () => {
  const result = evaluateProspectPromotion(valid());
  if (result.action !== "manual_owner_review_required" || result.createsCrmLead !== false || result.sendsOutreach !== false) {
    throw new Error("Manual owner review must remain mandatory");
  }
});
