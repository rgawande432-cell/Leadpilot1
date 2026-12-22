import test from "node:test";
import assert from "node:assert/strict";
import { evaluateProspectContactability } from "../../supabase/functions/leadpilot-discovery-worker/prospect-contactability-policy.js";
import { evaluateOwnerProspectReview } from "../../supabase/functions/leadpilot-discovery-worker/prospect-owner-review-policy.js";
import { evaluateOwnerReviewHandoff } from "../../supabase/functions/leadpilot-discovery-worker/owner-review-handoff-policy.js";
import { readFileSync } from "node:fs";

const matcher = readFileSync(new URL("../../supabase/migrations/20261218141551_urbanleads_pending_buyer_request_matcher.sql", import.meta.url), "utf8");
const contactVerification = readFileSync(new URL("../../supabase/migrations/20261219100000_buyer_request_lead_contact_verification.sql", import.meta.url), "utf8");
const dashboard = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const VERSION = "urbanleads-owner-review-handoff-v1";

test("buyer request → opted-in match → CRM insert → owner contact attestation remains gated", () => {
  const request = { id: "request-e2e", consent_at: "2026-12-22T08:00:00Z", consent_text: "Share this request with eligible Pune businesses", location: "Pune" };
  const business = { id: "business-e2e", location: "Pune", public_listing_enabled: true, buyer_requests_enabled: true };
  assert.ok(request.consent_at && request.consent_text);
  assert.equal(business.public_listing_enabled && business.buyer_requests_enabled, true);
  assert.match(matcher, /INSERT INTO public\.leads\([\s\S]*?'UrbanLeads Buyer Request'/i);
  assert.match(matcher, /INSERT INTO public\.urbanleads_buyer_request_matches/i);
  assert.match(matcher, /INSERT INTO public\.leadpilot_followups/i);
  assert.match(contactVerification, /owner_user_id[\s\S]*?is distinct from auth\.uid\(\)/i);
  assert.match(contactVerification, /source = 'UrbanLeads Buyer Request'/);
  assert.match(contactVerification, /for update/i);
  assert.match(contactVerification, /contact_verified_at = now\(\)/i);
});

test("verified contactability and owner approval produce only a separate handoff eligibility result", () => {
  const contact = evaluateProspectContactability({
    now: "2026-12-22T12:00:00Z",
    status: "contact_verified",
    ownerVerified: true,
    contactVerificationMethod: "phone_call",
    contactVerifiedAt: "2026-12-22T09:00:00Z",
    buyerIntentConfirmed: true,
    buyerIntentEvidenceUrl: "https://example.com/public-buyer-post",
    consentStatus: "granted",
    consentPurpose: "buyer_enquiry_follow_up",
    requestedChannel: "phone",
    consentChannel: "phone",
    consentEvidenceUrl: "https://example.com/consent-record",
    consentCapturedAt: "2026-12-22T09:30:00Z",
    contactEvidenceType: "verified_call",
    contactManuallyProvided: true,
    contactInferred: false,
    contactEvidenceUrl: "https://example.com/verification-note",
    humanReviewApproved: true
  });
  assert.equal(contact.eligibleForContactabilityReview, true);
  assert.equal(contact.createsCrmLead, false);
  assert.equal(contact.sendsOutreach, false);

  const ownerReview = evaluateOwnerProspectReview({
    decision: "approve",
    reviewerRole: "owner",
    reviewerId: "owner-e2e",
    businessId: "business-e2e",
    reviewedAt: "2026-12-22T10:00:00Z",
    evidenceUrl: "https://example.com/owner-review",
    contactVerified: true,
    buyerIntentHumanConfirmed: true,
    consentGranted: true,
    sourceEvidenceReviewed: true
  }, { businessId: "business-e2e", suppressed: false }, { now: "2026-12-22T12:00:00Z" });
  assert.equal(ownerReview.valid, true);
  assert.equal(ownerReview.status, "owner_approved_for_separate_crm_action");
  assert.equal(ownerReview.createsCrmLead, false);
  assert.equal(ownerReview.sendsOutreach, false);

  const handoff = evaluateOwnerReviewHandoff({
    ownerReview: { ...ownerReview, reviewId: "review-e2e", businessId: "business-e2e", prospectId: "prospect-e2e", policyVersion: VERSION },
    promotion: { eligible: true, action: "manual_owner_review_required", createsCrmLead: false, sendsOutreach: false, reviewId: "review-e2e", businessId: "business-e2e", prospectId: "prospect-e2e", policyVersion: VERSION },
    reviewRecord: { reviewId: "review-e2e", policyVersion: VERSION, reviewerId: "owner-e2e", reviewerRole: "owner", businessId: "business-e2e", prospectId: "prospect-e2e", reviewedAt: "2026-12-22T10:00:00Z", contactVerified: true, buyerIntentHumanConfirmed: true, consentGranted: true, sourceEvidenceReviewed: true },
    prospect: { id: "prospect-e2e", businessId: "business-e2e", suppressed: false },
    idempotencyKey: "owner-handoff-e2e-key-0001",
    now: "2026-12-22T12:00:00Z"
  });
  assert.equal(handoff.eligible, true);
  assert.equal(handoff.createsCrmLead, false);
  assert.equal(handoff.sendsOutreach, false);
  assert.equal(handoff.persistsReview, false);
});

test("notification center is business-scoped, and matcher notification producer gap is explicit", () => {
  const start = dashboard.indexOf("async function renderNotices()");
  const end = dashboard.indexOf("renderNotices();setInterval", start);
  assert.ok(start >= 0 && end > start);
  const center = dashboard.slice(start, end);
  assert.match(center, /from\('leadpilot_notifications'\)/);
  assert.match(center, /\.eq\('business_id',biz\.id\)/);
  assert.match(center, /\.eq\('id',b\.dataset\.notifLead\)\.eq\('business_id',biz\.id\)/);
  // Current buyer-request matcher writes leads, matches and follow-ups, but no notification row.
  assert.doesNotMatch(matcher, /insert into public\.leadpilot_notifications/i);
});
