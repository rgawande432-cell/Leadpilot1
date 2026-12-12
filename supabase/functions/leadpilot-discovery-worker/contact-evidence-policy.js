const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
const INDIAN_PHONE_PATTERN = /(?:\+?91[\s-]?)?[6-9]\d{9}\b/;

/**
 * Detect whether a public source visibly contains contact information.
 * Returns evidence flags only: it deliberately never returns or stores the
 * underlying phone number or email address. A human must verify any contact.
 */
export function detectExplicitContactEvidence(sourceText) {
  const text = String(sourceText ?? "");
  const hasEmail = EMAIL_PATTERN.test(text);
  const hasIndianPhone = INDIAN_PHONE_PATTERN.test(text);
  return {
    hasEmail,
    hasIndianPhone,
    hasAnyContact: hasEmail || hasIndianPhone,
    verificationStatus: "manual_verification_required",
    policy: "source_presence_only_no_contact_extraction",
  };
}
