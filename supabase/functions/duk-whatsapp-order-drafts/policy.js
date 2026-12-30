const clean = (value, max = 500) => String(value ?? "").normalize("NFKC").trim().slice(0, max);
const normalizePhone = value => {
  const digits = clean(value, 32).replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
};
const normalizeLocality = value => clean(value, 160).toLocaleLowerCase("en-IN")
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export const BUYER_SHARE_CONSENT =
  "I request UrbanLeads to share my requirement and contact details with up to five relevant local businesses that have opted in to receive enquiries, so they can respond to this request.";

/**
 * Build owner-reviewed buyer follow-up drafts from tenant-scoped, verified inputs.
 * @param {{business?: any, matches?: any[], requests?: any[], leads?: any[], pendingWithdrawals?: any[], now?: number, maxAgeDays?: number}} options
 */
export function buildOwnerWhatsAppDrafts({
  business, matches = [], requests = [], leads = [], pendingWithdrawals = [],
  now = Date.now(), maxAgeDays = 21,
} = {}) {
  if (!business || business.public_listing_enabled !== true || business.buyer_requests_enabled !== true) {
    return { ok: false, reason: "business_not_opted_in", drafts: [] };
  }
  const requestsById = new Map(requests.map(row => [row.id, row]));
  const leadsById = new Map(leads.map(row => [row.id, row]));
  const withdrawn = new Set(pendingWithdrawals.map(row => row.request_id));
  const seen = new Set();
  const drafts = [];
  for (const match of matches) {
    const request = requestsById.get(match.request_id);
    const lead = leadsById.get(match.lead_id);
    if (!request || !lead || seen.has(request.id) || withdrawn.has(request.id)) continue;
    if (lead.business_id !== business.id || lead.source !== "UrbanLeads Buyer Request" ||
        lead.qualification_status === "Consent revoked") continue;
    if (request.consent_revoked_at || request.consent_text !== BUYER_SHARE_CONSENT ||
        !request.consent_at || !request.contact_verified_at ||
        request.contact_verified_channel !== "phone") continue;
    const createdAt = Date.parse(request.created_at || "");
    const matchedAt = Date.parse(match.created_at || "");
    const consentAt = Date.parse(request.consent_at || "");
    const verifiedAt = Date.parse(request.contact_verified_at || "");
    const maxAgeMs = maxAgeDays * 86400000;
    if (!Number.isFinite(createdAt) || createdAt > now || now - createdAt > maxAgeMs) continue;
    if (!Number.isFinite(matchedAt) || matchedAt > now || now - matchedAt > maxAgeMs) continue;
    if (!Number.isFinite(consentAt) || consentAt > now) continue;
    if (!Number.isFinite(verifiedAt) || verifiedAt > now) continue;
    const buyerPhone = normalizePhone(request.phone);
    if (!buyerPhone || normalizePhone(lead.phone) !== buyerPhone) continue;
    const buyerName = clean(request.customer_name, 100);
    const category = clean(request.category, 120);
    const requirement = clean(request.requirement, 1000);
    const locality = clean(request.customer_location, 160);
    if (buyerName.length < 2 || category.length < 2 || requirement.length < 15 ||
        normalizeLocality(locality).length < 2) continue;
    const message = [
      "Hello " + buyerName + ",",
      "This is " + clean(business.name, 120) + " responding to your UrbanLeads enquiry.",
      "Your requirement: " + requirement,
      "Category: " + category,
      "Location: " + locality,
      "We have received your request. Please reply with any additional details needed so we can check availability and respond accurately.",
      "Thank you."
    ].join("\n");
    drafts.push({
      requestRef: request.id,
      buyerName,
      buyerPhone,
      category,
      locality,
      requirement,
      createdAt: request.created_at,
      matchScore: Number.isInteger(match.match_score) ? match.match_score : null,
      message,
      status: "awaiting_owner_approval",
      safeToSend: false,
    });
    seen.add(request.id);
    if (drafts.length >= 50) break;
  }
  return { ok: true, drafts, safeToSend: false, requiresOwnerApproval: true };
}
