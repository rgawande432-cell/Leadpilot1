export const HUMAN_INTELLIGENCE_POLICY_VERSION = "urbanleads-human-intelligence-v1";
export function isHttpsEvidenceUrl(value) {
  try {
    const u = new URL(String(value ?? "").trim());
    return u.protocol === "https:" && Boolean(u.hostname.includes(".")) &&
      !u.username && !u.password && !["localhost","127.0.0.1","::1"].includes(u.hostname);
  } catch { return false; }
}
function localityEvidenceItems(value) {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object" && Array.isArray(value.matches)) return value.matches;
  return [];
}
const INDIA_STATES_AND_UTS = new Set([
  "andhra pradesh","arunachal pradesh","assam","bihar","chhattisgarh","goa","gujarat",
  "haryana","himachal pradesh","jharkhand","karnataka","kerala","madhya pradesh",
  "maharashtra","manipur","meghalaya","mizoram","nagaland","odisha","punjab",
  "rajasthan","sikkim","tamil nadu","telangana","tripura","uttar pradesh",
  "uttarakhand","west bengal","delhi","jammu and kashmir","ladakh","puducherry",
  "andaman and nicobar islands","chandigarh","dadra and nagar haveli and daman and diu",
  "lakshadweep"
]);
function targetLocationParts(value) {
  const parts = String(value || "").toLowerCase().split(/[,;|]/).map(x => x.trim()).filter(Boolean);
  const cities = parts.filter(x => !["india","bharat"].includes(x) && !INDIA_STATES_AND_UTS.has(x));
  const states = parts.filter(x => INDIA_STATES_AND_UTS.has(x));
  return {
    // India/Bharat is nationwide only when no narrower city or state was supplied.
    nationwide: parts.some(x => ["india","bharat"].includes(x)) && cities.length === 0 && states.length === 0,
    cities,
    states
  };
}
export function hasLocalityEvidence(value) {
  return localityEvidenceItems(value).some(x => x && typeof x === "object" &&
    String(x.city || x.locality || "").trim() && String(x.evidence || "").trim());
}
export function isApprovedPublicPostUrl(value) {
  try {
    const u = new URL(String(value ?? "").trim());
    if (u.protocol !== "https:" || !u.hostname || u.username || u.password) return false;
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const path = u.pathname.toLowerCase();
    const on = (domain) => host === domain || host.endsWith("." + domain);
    const parts = path.split("/").filter(Boolean);
    if (on("x.com") || on("twitter.com")) return parts.length >= 3 && parts[1] === "status" && /^\d+$/.test(parts[2]);
    if (on("bsky.app")) return parts.length >= 4 && parts[0] === "profile" && parts[2] === "post";
    if (on("linkedin.com")) return (parts[0] === "posts" && parts.length >= 2) || (parts[0] === "feed" && parts[1] === "update" && path.includes("urn:li:activity:"));
    if (on("quora.com")) return parts.length >= 1 && !["profile","topic","space","search","settings","about","contact","business","login","signup"].includes(parts[0]);
    return false;
  } catch { return false; }
}
export function isApprovedPublicPostUrl(value) {
  try {
    const u = new URL(String(value ?? "").trim());
    if (u.protocol !== "https:" || !u.hostname || u.username || u.password) return false;
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    const path = u.pathname.toLowerCase();
    const on = (domain) => host === domain || host.endsWith("." + domain);
    const parts = path.split("/").filter(Boolean);
    if (on("x.com") || on("twitter.com")) return parts.length >= 3 && parts[1] === "status" && /^\\d+$/.test(parts[2]);
    if (on("bsky.app")) return parts.length >= 4 && parts[0] === "profile" && parts[2] === "post";
    if (on("linkedin.com")) return (parts[0] === "posts" && parts.length >= 2) || (parts[0] === "feed" && parts[1] === "update" && path.includes("urn:li:activity:"));
    if (on("quora.com")) return parts.length >= 1 && !["profile","topic","space","search","settings","about","contact","business","login","signup"].includes(parts[0]);
    return false;
  } catch { return false; }
}
export function assessHumanReview({business={},prospect={},signal={},now=Date.now()}={}) {
  const categoryText = [business.business_type,business.niche].map(x=>String(x||"").toLowerCase()).join(" ");
  const b2bOnly = /digital marketing|marketing agency|wholesale|distributor|industrial supplier|b2b software|enterprise software|bulk supplier|manufacturer|raw material supplier/.test(categoryText);
  const target = targetLocationParts(business.location);
  const evidenceLocations = localityEvidenceItems(prospect.location_evidence)
    .concat(localityEvidenceItems(signal.location_evidence))
    .filter(x => x && typeof x === "object")
    .map(x => ({
      city: String(x.city || x.locality || "").toLowerCase().trim(),
      state: String(x.state || "").toLowerCase().trim()
    }));
  // City targets require exact city/locality evidence. A state name appearing
  // in a city field must never satisfy a city-level target.
  const areaMatches = target.nationwide ||
    (target.cities.length > 0
      ? target.cities.some(city => evidenceLocations.some(item => item.city === city))
      : target.states.some(state => evidenceLocations.some(item => item.state === state)));
  const published = Date.parse(String(signal.signal_date ?? ""));
  const ageDays = Number.isFinite(published) ? Math.floor((now-published)/86400000) : null;
  const contactVerified = Date.parse(String(prospect.contact_verified_at ?? ""));
  const contactAgeDays = Number.isFinite(contactVerified) ? Math.floor((now-contactVerified)/86400000) : null;
  const contactMethod = String(prospect.contact_verification_method || "");
  const contactNote = String(prospect.contact_verification_note || "").trim();
  const contactVerificationRecorded = prospect.status === "contact_verified" &&
    ["phone_call", "email_reply", "customer_form", "other"].includes(contactMethod) &&
    contactNote.length >= 10 && contactNote.length <= 500;
  const checks = {
    source_url_valid: isApprovedPublicPostUrl(prospect.source_url) && isApprovedPublicPostUrl(signal.source_url || prospect.source_url),
    source_date_fresh: ageDays !== null && ageDays >= 0 && ageDays <= 30,
    explicit_buyer_intent: signal.intent_type === "explicit",
    category_context_present: Boolean(String(business.niche || business.business_type || "").trim()) && !b2bOnly,
    locality_evidence_present: (hasLocalityEvidence(prospect.location_evidence) || hasLocalityEvidence(signal.location_evidence)) && areaMatches,
    contact_owner_verified: contactVerificationRecorded && contactAgeDays !== null && contactAgeDays >= 0 && contactAgeDays <= 90,
  };
  const warnings = Object.entries(checks).filter(([,ok])=>!ok).map(([key])=>key);
  const evidenceScore = Object.values(checks).filter(Boolean).length;
  const evidenceTotal = Object.keys(checks).length;
  const evidenceConfidence = Math.round((evidenceScore / evidenceTotal) * 100);
  const reviewTrace = Object.entries(checks).map(([key,passed])=>({check:key,passed,weight:Math.round(100/evidenceTotal)}));
  return {
    policyVersion:HUMAN_INTELLIGENCE_POLICY_VERSION,checks,warnings,ageDays,evidenceScore,evidenceTotal,evidenceConfidence,reviewTrace,
    recommendation:warnings.length ? "needs_human_verification" : "ready_for_human_decision",
    explanation:warnings.length
      ? "One or more evidence checks are missing. Keep this as a research candidate; do not promote it."
      : "Evidence checks passed. A human must still confirm buyer intent, contact evidence and explicit channel-specific consent.",
    sideEffects:{createsCrmLead:false,sendsOutreach:false}
  };
}
export function validateHumanReviewSubmission(input={}) {
  const reasons=[];
  if (!["approved_for_manual_crm_review","rejected"].includes(String(input.decision||""))) reasons.push("decision_invalid");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(input.idempotencyKey||""))) reasons.push("idempotency_key_invalid");
  if (!/^[a-z0-9_]{3,60}$/.test(String(input.reasonCode||""))) reasons.push("reason_code_invalid");
  if (input.decision === "approved_for_manual_crm_review") {
    if (input.assessment?.warnings?.length) reasons.push("evidence_checks_incomplete");
    if (input.buyerIntentConfirmed !== true) reasons.push("buyer_intent_not_human_confirmed");
    if (input.sourceEvidenceReviewed !== true) reasons.push("source_evidence_not_reviewed");
    if (input.consentGranted !== true) reasons.push("explicit_consent_not_granted");
    if (input.consentPurpose !== "buyer_enquiry_follow_up") reasons.push("consent_purpose_invalid");
    if (!["phone","email","whatsapp"].includes(String(input.consentChannel||""))) reasons.push("consent_channel_invalid");
    if (!isHttpsEvidenceUrl(input.contactEvidenceUrl)) reasons.push("contact_evidence_url_invalid");
    if (!isHttpsEvidenceUrl(input.consentEvidenceUrl)) reasons.push("consent_evidence_url_invalid");
  }
  return {valid:reasons.length===0,reasons,createsCrmLead:false,sendsOutreach:false};
}
