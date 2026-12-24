import test from "node:test";
import assert from "node:assert/strict";
import { buildDukaanWhatsAppOrderDrafts } from "../../ai-dukaan/whatsapp-order-draft.js";

const now = Date.parse("2026-12-24T12:00:00.000Z");
const buyerRequest = {
  source: "UrbanLeads Buyer Request",
  consent_at: "2026-12-24T10:00:00.000Z",
  consent_text: "Explicit request to share this enquiry with opted-in local businesses.",
  created_at: "2026-12-24T10:00:00.000Z",
  customer_name: "Asha",
  phone: "+91 98765 43210",
  category: "Grocery",
  requirement: "I need 20 kg rice delivered to my shop this week.",
  customer_location: "Pimpri, Pune"
};
const qualification = {
  otp_verified: true, explicit_buyer_intent: true, freshness_verified: true,
  locality_verified: true, category_match_verified: true,
  buyer_contact_share_consent: true
};
const supplier = id => ({
  id, name: "Supplier " + id, phone: "+91 91234 56780",
  is_active: true, public_listing_enabled: true,
  buyer_requests_enabled: true, whatsapp_order_opt_in: true
});
const match = (id, changes = {}) => ({
  supplier: supplier(id), eligible: true, locality_verified: true,
  category_match_verified: true, matched_locality: "Pimpri, Pune", ...changes
});

test("creates an owner-review draft from a verified and consented buyer request", () => {
  const result = buildDukaanWhatsAppOrderDrafts({
    buyerRequest, qualification, matches: [match("s1")], now
  });
  assert.equal(result.ok, true);
  assert.equal(result.drafts.length, 1);
  assert.equal(result.drafts[0].status, "awaiting_owner_approval");
  assert.equal(result.drafts[0].safeToSend, false);
  assert.match(result.drafts[0].message, /20 kg rice/);
});

test("fails closed when buyer verification, intent or sharing consent is missing", () => {
  for (const key of Object.keys(qualification)) {
    const result = buildDukaanWhatsAppOrderDrafts({
      buyerRequest, qualification: { ...qualification, [key]: false },
      matches: [match("s1")], now
    });
    assert.equal(result.ok, false, key);
  }
  assert.equal(buildDukaanWhatsAppOrderDrafts({
    buyerRequest: { ...buyerRequest, consent_text: "" }, qualification,
    matches: [match("s1")], now
  }).ok, false);
});

test("rejects requests outside the 21-day freshness window", () => {
  const result = buildDukaanWhatsAppOrderDrafts({
    buyerRequest: { ...buyerRequest, created_at: "2026-12-01T11:59:59.000Z" },
    qualification, matches: [match("s1")], now
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "buyer_request_outside_freshness_window");
});

test("requires active supplier listing and both enquiry and WhatsApp opt-ins", () => {
  for (const changes of [
    { is_active: false }, { public_listing_enabled: false },
    { buyer_requests_enabled: false }, { whatsapp_order_opt_in: false },
    { phone: "123" }
  ]) {
    const result = buildDukaanWhatsAppOrderDrafts({
      buyerRequest, qualification,
      matches: [match("s1", { supplier: { ...supplier("s1"), ...changes } })], now
    });
    assert.equal(result.ok, false);
  }
});

test("requires verified locality and category match for each supplier", () => {
  const result = buildDukaanWhatsAppOrderDrafts({
    buyerRequest, qualification,
    matches: [
      match("s1", { locality_verified: false }),
      match("s2", { category_match_verified: false }),
      match("s3", { matched_locality: "Hadapsar, Pune" })
    ], now
  });
  assert.equal(result.ok, false);
});

test("deduplicates supplier matches and enforces a maximum of five", () => {
  const matches = [
    ...Array.from({ length: 8 }, (_, i) => match("supplier-" + i)),
    match("supplier-0")
  ];
  const result = buildDukaanWhatsAppOrderDrafts({
    buyerRequest, qualification, matches, now
  });
  assert.equal(result.drafts.length, 5);
  assert.equal(new Set(result.drafts.map(draft => draft.supplierId)).size, 5);
});

test("owner approval updates draft state but the result remains non-sendable", () => {
  const result = buildDukaanWhatsAppOrderDrafts({
    buyerRequest, qualification, matches: [match("s1")],
    ownerApproved: true, now
  });
  assert.equal(result.drafts[0].status, "owner_approved_draft");
  assert.equal(result.drafts[0].ownerApproved, true);
  assert.equal(result.drafts[0].safeToSend, false);
  assert.equal(result.safeToSend, false);
});
