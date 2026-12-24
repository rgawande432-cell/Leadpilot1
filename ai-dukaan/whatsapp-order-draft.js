/**
 * AI Dukaan -> UrbanLeads Buyer Engine WhatsApp draft policy.
 * Draft-only: no WhatsApp API, network, send, or auto-open capability.
 * Qualification evidence must come from the trusted server-side Buyer Engine.
 */
const clean = (value, max = 500) => String(value ?? "").trim().slice(0, max);
const normalizePhone = value => {
  const digits = clean(value, 32).replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
};
const normalizedLocality = value => clean(value, 160)
  .normalize("NFKC").toLocaleLowerCase("en-IN")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();

function eligibleBuyerRequest(request, qualification) {
  if (!request || !qualification) return false;
  return request.source === "UrbanLeads Buyer Request" &&
    Boolean(request.consent_at) && Boolean(clean(request.consent_text, 500)) &&
    qualification.otp_verified === true &&
    qualification.explicit_buyer_intent === true &&
    qualification.freshness_verified === true &&
    qualification.locality_verified === true &&
    qualification.category_match_verified === true &&
    qualification.buyer_contact_share_consent === true &&
    Boolean(normalizePhone(request.phone));
}

function eligibleSupplier(supplier) {
  return Boolean(supplier) &&
    supplier.is_active === true &&
    supplier.public_listing_enabled === true &&
    supplier.buyer_requests_enabled === true &&
    supplier.whatsapp_order_opt_in === true &&
    Boolean(normalizePhone(supplier.whatsapp_phone || supplier.phone));
}

/** Prepare at most five distinct supplier drafts. Never sends or persists. */
export function buildDukaanWhatsAppOrderDrafts({
  buyerRequest,
  qualification,
  matches = [],
  ownerApproved = false,
  now = Date.now(),
} = {}) {
  if (!eligibleBuyerRequest(buyerRequest, qualification)) {
    return { ok: false, reason: "buyer_request_not_fully_verified", drafts: [], safeToSend: false };
  }
  const createdAt = Date.parse(buyerRequest.created_at || "");
  if (!Number.isFinite(createdAt) || createdAt > now || now - createdAt > 21 * 24 * 60 * 60 * 1000) {
    return { ok: false, reason: "buyer_request_outside_freshness_window", drafts: [], safeToSend: false };
  }
  const buyerLocality = normalizedLocality(buyerRequest.customer_location);
  if (!buyerLocality) return { ok: false, reason: "buyer_locality_missing", drafts: [], safeToSend: false };

  const seen = new Set();
  const drafts = [];
  for (const match of matches) {
    const supplier = match?.supplier;
    const supplierId = clean(supplier?.id, 80);
    if (!supplierId || seen.has(supplierId) || match?.eligible !== true ||
        match?.locality_verified !== true || match?.category_match_verified !== true ||
        normalizedLocality(match?.matched_locality) !== buyerLocality ||
        !eligibleSupplier(supplier)) continue;

    const recipient = normalizePhone(supplier.whatsapp_phone || supplier.phone);
    const buyerName = clean(buyerRequest.customer_name, 100);
    const buyerPhone = normalizePhone(buyerRequest.phone);
    const category = clean(buyerRequest.category, 120);
    const requirement = clean(buyerRequest.requirement, 800);
    const locality = clean(buyerRequest.customer_location, 160);
    if (!recipient || !buyerName || !category || requirement.length < 15) continue;

    drafts.push({
      supplierId,
      supplierName: clean(supplier.name, 120),
      recipientPhone: recipient,
      message: [
        "UrbanLeads customer enquiry — please review availability.",
        "Buyer: " + buyerName,
        "Requirement: " + requirement,
        "Category: " + category,
        "Location: " + locality,
        "Buyer contact (shared with explicit consent): " + buyerPhone,
        "Please reply directly to the buyer only if you can fulfil this request."
      ].join("\n"),
      status: ownerApproved ? "owner_approved_draft" : "awaiting_owner_approval",
      ownerApproved: ownerApproved === true,
      safeToSend: false,
    });
    seen.add(supplierId);
    if (drafts.length === 5) break;
  }

  return {
    ok: drafts.length > 0,
    reason: drafts.length ? null : "no_eligible_opted_in_supplier",
    drafts,
    safeToSend: false,
    requiresOwnerApproval: true,
  };
}
