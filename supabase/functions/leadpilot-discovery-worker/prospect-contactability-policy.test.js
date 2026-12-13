import test from "node:test";
import assert from "node:assert/strict";
import { evaluateProspectContactability } from "./prospect-contactability-policy.js";

const valid = {
  now: "2026-12-12T12:00:00.000Z",
  status: "contact_verified",
  ownerVerified: true,
  contactVerificationMethod: "phone_call",
  contactVerifiedAt: "2026-12-10T10:00:00.000Z",
  buyerIntentConfirmed: true,
  buyerIntentEvidenceUrl: "https://example.com/post/1",
  consentStatus: "granted",
  consentPurpose: "buyer_enquiry_follow_up",
  requestedChannel: "phone",
  consentChannel: "phone",
  consentEvidenceUrl: "https://example.com/consent/1",
  consentCapturedAt: "2026-12-10T11:00:00.000Z",
  contactEvidenceType: "verified_call",
  contactManuallyProvided: true,
  contactInferred: false,
  contactEvidenceUrl: "https://example.com/evidence/1",
  humanReviewApproved: true,
};

test("allows only a fully evidenced, manually reviewed contactability candidate", () => {
  const result = evaluateProspectContactability(valid);
  assert.equal(result.eligibleForContactabilityReview, true);
  assert.deepEqual(result.reasons, []);
  assert.equal(result.createsCrmLead, false);
  assert.equal(result.sendsOutreach, false);
  assert.equal(result.extractsOrStoresContactDetails, false);
});

const cases = [
  ["unverified prospect", { status: "needs_contact_verification" }, "contact_not_verified"],
  ["missing owner verification", { ownerVerified: false }, "owner_verification_missing"],
  ["unsupported verification method", { contactVerificationMethod: "profile_lookup" }, "verification_method_invalid"],
  ["missing verification timestamp", { contactVerifiedAt: "" }, "contact_verification_timestamp_missing_or_invalid"],
  ["future verification timestamp", { contactVerifiedAt: "2027-01-01T00:00:00Z" }, "contact_verification_in_future"],
  ["unconfirmed buyer intent", { buyerIntentConfirmed: false }, "buyer_intent_not_confirmed"],
  ["invalid buyer evidence", { buyerIntentEvidenceUrl: "http://example.com/post" }, "buyer_intent_evidence_invalid"],
  ["consent absent", { consentStatus: "unknown" }, "consent_not_granted"],
  ["wrong consent purpose", { consentPurpose: "marketing" }, "consent_purpose_invalid"],
  ["invalid requested channel", { requestedChannel: "sms" }, "requested_channel_invalid"],
  ["invalid consent channel", { consentChannel: "sms" }, "consent_channel_invalid"],
  ["channel mismatch", { consentChannel: "email" }, "channel_not_covered_by_consent"],
  ["invalid consent evidence", { consentEvidenceUrl: "javascript:alert(1)" }, "consent_evidence_invalid"],
  ["missing consent timestamp", { consentCapturedAt: "" }, "consent_timestamp_missing_or_invalid"],
  ["future consent timestamp", { consentCapturedAt: "2027-01-01T00:00:00Z" }, "consent_in_future"],
  ["consent predates verification", { consentCapturedAt: "2026-12-09T00:00:00Z" }, "consent_predates_contact_verification"],
  ["revoked consent", { consentRevokedAt: "2026-12-11T00:00:00Z" }, "consent_revoked"],
  ["opted-out contact", { optedOut: true }, "contact_opted_out"],
  ["suppressed contact", { suppressed: true }, "contact_suppressed"],
  ["expired consent", { consentExpiresAt: "2026-12-11T00:00:00Z" }, "consent_expired"],
  ["expiry before capture", { consentExpiresAt: "2026-12-10T10:30:00Z" }, "consent_expiry_not_after_capture"],
  ["unsupported contact evidence type", { contactEvidenceType: "social_profile" }, "contact_evidence_type_invalid"],
  ["contact not manually supplied", { contactManuallyProvided: false }, "contact_not_manually_provided"],
  ["inferred contact", { contactInferred: true }, "inferred_contact_rejected"],
  ["invalid contact evidence", { contactEvidenceUrl: "https://user:pass@example.com/x" }, "contact_evidence_invalid"],
  ["missing human approval", { humanReviewApproved: false }, "human_review_not_approved"],
];

for (const [name, patch, expectedReason] of cases) {
  test("blocks " + name, () => {
    const result = evaluateProspectContactability({ ...valid, ...patch });
    assert.equal(result.eligibleForContactabilityReview, false);
    assert.ok(result.reasons.includes(expectedReason), result.reasons.join(", "));
    assert.equal(result.createsCrmLead, false);
    assert.equal(result.sendsOutreach, false);
  });
}
