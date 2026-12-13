const ROLES = new Set(["owner", "admin", "lead_manager"]);
const DECISIONS = new Set(["approve", "reject"]);
const CONTACT_KEYS = new Set(["email", "emailaddress", "phone", "phonenumber", "mobile", "mobilenumber", "contactnumber"]);
const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const INDIAN_PHONE_RE = /(?:\+?91[\s.-]?)?[6-9](?:[\s.-]?\d){9}\b/;
function safeEvidenceUrl(value) { try { const u = new URL(String(value ?? "").trim()); return u.protocol === "https:" && u.hostname.includes(".") && !u.username && !u.password && !["localhost", "127.0.0.1", "::1"].includes(u.hostname); } catch { return false; } }
function hasContactKey(value, depth = 0) {
 if (!value || typeof value !== "object" || depth > 4) return false;
 for (const [key, child] of Object.entries(value)) {
  if (CONTACT_KEYS.has(String(key).toLowerCase().replace(/[^a-z]/g, ""))) return true;
  if (child && typeof child === "object" && hasContactKey(child, depth + 1)) return true;
 }
 return false;
}
function hasRawContactInNotes(review) {
 const notes = [review.notes, review.comment, review.reviewerNotes, review.reason].filter(x => typeof x === "string").join("\n");
 return EMAIL_RE.test(notes) || INDIAN_PHONE_RE.test(notes);
}
/** Pure human-review gate; no persistence, CRM insert, or outreach. */
export function evaluateOwnerProspectReview(review = {}, prospect = {}, options = {}) {
 const reasons = [];
 const now = Number.isFinite(options.now) ? options.now : (Number.isFinite(Date.parse(String(options.now ?? ""))) ? Date.parse(String(options.now)) : Date.now());
 const at = Date.parse(String(review.reviewedAt ?? ""));
 const decision = String(review.decision ?? "").trim().toLowerCase();
 if (!DECISIONS.has(decision)) reasons.push("review_decision_invalid");
 if (!ROLES.has(String(review.reviewerRole ?? "").trim().toLowerCase())) reasons.push("reviewer_role_not_permitted");
 if (!String(review.reviewerId ?? "").trim()) reasons.push("reviewer_identity_missing");
 if (!String(review.businessId ?? "") || String(review.businessId) !== String(prospect.businessId ?? "")) reasons.push("review_business_scope_mismatch");
 if (!Number.isFinite(at) || at > now) reasons.push("review_timestamp_invalid");
 if (!safeEvidenceUrl(review.evidenceUrl)) reasons.push("review_evidence_url_invalid");
 if (review.contactVerified !== true) reasons.push("contact_not_verified");
 if (review.buyerIntentHumanConfirmed !== true) reasons.push("buyer_intent_not_human_confirmed");
 if (review.consentGranted !== true) reasons.push("consent_not_confirmed");
 if (review.consentRevoked === true || prospect.suppressed === true) reasons.push("contact_not_contactable");
 if (review.sourceEvidenceReviewed !== true) reasons.push("source_evidence_not_reviewed");
 if (review.reviewerIsProspect === true) reasons.push("self_review_not_allowed");
 if (review.containsRawContactData === true || review.notesContainRawContactData === true || hasContactKey(review) || hasRawContactInNotes(review)) reasons.push("raw_contact_data_forbidden");
 const valid = reasons.length === 0;
 return { valid, decision: decision || "invalid", status: valid ? (decision === "approve" ? "owner_approved_for_separate_crm_action" : "owner_rejected") : "review_blocked", reasons, createsCrmLead: false, sendsOutreach: false };
}