const buyerSupplyPattern = /\\b(?:looking for|need|seeking|require|requiring|want|request(?:ing)?|searching for)\\s+(?:(?:a|an|some|reliable|trusted|local|bulk|wholesale)\\s+)*(?:suppliers?|vendors?|manufacturers?|wholesalers?|distributors?|dealers?|stockists?)\\b/i;
const buyerProcurementPattern = /\\b(?:rfq|request for quotation|request for quote|eoi)\\b.{0,80}\\b(?:for|of)\\b|\\b(?:seeking|requesting|need|require)\\b.{0,80}\\b(?:quotations?|proposals?|bids?)\\b|\\bpurchase order\\b.{0,60}\\b(?:for|to buy|to procure)\\b/i;
const sellerPromotionPattern = /(?:contact us for|we provide|we offer|our services|our company|call now|dm us|whatsapp us|book now|available now|limited offer|special offer|visit our (?:store|shop|website)|follow us|message us|free consultation|best price guaranteed)/i;
const supplierIdentityPattern = /(?:we are|we're|we manufacture|we supply|we distribute|manufacturer of|supplier of|authorized dealer|official dealer|as a supplier|as a manufacturer|as a dealer)\\b/i;
const labourProcurementPattern = /(?:subcontractors?|labou?rs?|manpower|workforce|tender(?: notice)?)/i;

/** Public posts must carry a valid, non-future publication date within the freshness window. */
export function evaluatePublicIntentCandidate({ post = {}, text = "", matched = [], areaMatch = false, now = Date.now(), freshnessWindowMs = 21 * 86400000 } = {}) {
  const dateValue = typeof post?.date === "string" ? post.date.trim() : "";
  const parsedDate = dateValue ? Date.parse(dateValue) : NaN;
  let freshnessReason = "fresh";
  if (!dateValue) freshnessReason = "missing_publication_date";
  else if (!Number.isFinite(parsedDate)) freshnessReason = "invalid_publication_date";
  else if (parsedDate > Number(now)) freshnessReason = "future_publication_date";
  else if (Number(now) - parsedDate > freshnessWindowMs) freshnessReason = "stale_publication_date";
  const normalizedText = String(text || "");
  const buyerSupply = buyerSupplyPattern.test(normalizedText);
  const buyerProcurement = buyerProcurementPattern.test(normalizedText);
  const seller = sellerPromotionPattern.test(normalizedText) ||
    (supplierIdentityPattern.test(normalizedText) && !buyerSupply && !buyerProcurement);
  const labourProcurement = labourProcurementPattern.test(normalizedText) && !buyerSupply && !buyerProcurement;
  const directIntent = /(?:looking for|need|want|request|seeking|recommend|suggest|quote|quotation|price|cost|budget|buy|purchase|hire|chahiye|खरीदना|मुझे चाहिए)/i.test(normalizedText) || buyerSupply || buyerProcurement;
  const hasMatch = Array.isArray(matched) && matched.length > 0;
  const eligible = hasMatch && !!areaMatch && directIntent && !seller && !labourProcurement && freshnessReason === "fresh";
  let reviewReason = "No direct customer buying request found.";
  if (eligible && (buyerSupply || buyerProcurement)) reviewReason = "Buyer is explicitly seeking a supplier, vendor, manufacturer or quotation.";
  else if (eligible) reviewReason = "Dated public customer-authored post, business terms, target area and direct buying language matched.";
  else if (freshnessReason !== "fresh") reviewReason = freshnessReason.replaceAll("_", " ") + ".";
  else if (seller) reviewReason = "Seller promotion or supplier self-identification rejected.";
  else if (labourProcurement) reviewReason = "Labour, subcontractor or tender recruitment is not customer demand.";
  else if (!hasMatch) reviewReason = "Business/product relevance not verified.";
  else if (!areaMatch) reviewReason = "Target area not verified in post text.";
  return { eligible, fresh: freshnessReason === "fresh", freshness_reason: freshnessReason, buyer_supply: buyerSupply || buyerProcurement, seller_or_procurement: seller || labourProcurement, review_reason: reviewReason };
}

/** Normalize text consistently without losing Indian-language letters or short product acronyms. */
export function normalizeBusinessSearchText(value = "") {
  return String(value ?? "").normalize("NFC").toLocaleLowerCase("en-IN")
    .replace(/[\\p{Z}\\s]+/gu, " ").trim();
}

function businessSearchTokens(value = "") {
  return normalizeBusinessSearchText(value).split(/[^\\p{L}\\p{N}]+/u).filter(Boolean);
}

/** Match complete words (including short terms such as AC/RO), never arbitrary substrings. */
export function matchBusinessTerms(text = "", terms = []) {
  const textTokens = new Set(businessSearchTokens(text));
  const normalizedTerms = [...new Set((Array.isArray(terms) ? terms : [])
    .filter(value => typeof value === "string" || typeof value === "number")
    .map(value => normalizeBusinessSearchText(value))
    .filter(Boolean))];
  return normalizedTerms.filter(term => {
    const termTokens = businessSearchTokens(term);
    return termTokens.length > 0 && termTokens.every(token => textTokens.has(token));
  });
}

/** Canonicalize URL variants so tracking parameters/fragments do not inflate public-post counts. */
export function canonicalizePublicPostUrl(value = "") {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    url.hostname = url.hostname.toLowerCase().replace(/^www\\./, "");
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(?:utm_.+|fbclid|gclid|dclid|mc_cid|mc_eid|ref|ref_src|source)$/i.test(key)) {
        url.searchParams.delete(key);
      }
    }
    url.searchParams.sort();
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\\/+$/, "");
    return url.toString();
  } catch {
    // Keep legacy opaque test/provider identifiers stable; public URL policy runs before this helper.
    return raw;
  }
}

/** Deduplicate repeated provider hits by canonical URL while preserving first-seen order. */
export function dedupePublicPosts(posts = []) {
  const seen = new Set();
  return (Array.isArray(posts) ? posts : []).filter(post => {
    const key = canonicalizePublicPostUrl(post?.url);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
