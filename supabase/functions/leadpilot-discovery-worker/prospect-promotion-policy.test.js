import { evaluateProspectPromotion } from "./prospect-promotion-policy.js";

const valid = () => ({
  now: "2027-01-01T00:00:00.000Z",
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

Deno.test("allows fully evidenced eligibility while keeping manual owner review mandatory", () => {
  const result = evaluateProspectPromotion(valid());
  if (!result.eligible || result.reasons.length) throw new Error("Complete evidence should pass the eligibility gate");
  if (result.createsCrmLead || result.sendsOutreach || result.action !== "manual_owner_review_required") {
    throw new Error("Policy evaluation must never create leads or send outreach");
  }
});

Deno.test("requires separately human-confirmed buyer intent and explicit consent", () => {
  const input = valid();
  input.buyerIntentConfirmed = false;
  input.consentStatus = "unknown";
  const result = evaluateProspectPromotion(input);
  if (!result.reasons.includes("buyer_intent_not_human_confirmed") || !result.reasons.includes("explicit_consent_not_granted")) {
    throw new Error("Missing intent confirmation or consent must block eligibility");
  }
});

Deno.test("rejects non-HTTPS, malformed, localhost, and credential-bearing evidence URLs", () => {
  for (const url of ["http://example.com/evidence", "javascript:alert(1)", "https://localhost/evidence", "https://user:pass@example.com/evidence", "not-a-url"]) {
    const input = valid();
    input.contactEvidenceUrl = url;
    const result = evaluateProspectPromotion(input);
    if (result.eligible || !result.reasons.includes("contact_evidence_url_missing_or_invalid")) {
      throw new Error("Unsafe evidence URL accepted: " + url);
    }
  }
});

Deno.test("rejects consent timestamps before contact verification and future timestamps", () => {
  const earlier = valid();
  earlier.consentCapturedAt = "2026-12-12T09:59:59.000Z";
  if (!evaluateProspectPromotion(earlier).reasons.includes("consent_timestamp_invalid_or_before_contact_verification")) {
    throw new Error("Consent before contact verification must be rejected");
  }
  const future = valid();
  future.contactVerifiedAt = "2027-01-02T00:00:00.000Z";
  if (!evaluateProspectPromotion(future).reasons.includes("contact_verification_timestamp_invalid")) {
    throw new Error("Future contact verification timestamp must be rejected");
  }
});

Deno.test("blocks missing evidence URLs, invalid timestamps, and unsupported verification methods", () => {
  const input = valid();
  input.contactEvidenceUrl = "";
  input.consentEvidenceUrl = "";
  input.contactVerifiedAt = "not-a-date";
  input.consentCapturedAt = "";
  input.contactVerificationMethod = "ai_inferred";
  const result = evaluateProspectPromotion(input);
  for (const reason of ["contact_evidence_url_missing_or_invalid", "consent_evidence_url_missing_or_invalid", "contact_verification_timestamp_invalid", "consent_timestamp_invalid_or_before_contact_verification", "verification_method_missing_or_invalid"]) {
    if (!result.reasons.includes(reason)) throw new Error("Missing expected rejection reason: " + reason);
  }
});

Deno.test("blocks missing channel-specific outreach authorization", () => {
  const input = valid();
  input.outreachChannel = "";
  if (!evaluateProspectPromotion(input).reasons.includes("outreach_channel_missing_or_invalid")) {
    throw new Error("Missing outreach channel must block eligibility");
  }
});
