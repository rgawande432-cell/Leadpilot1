import { detectExplicitContactEvidence } from "./contact-evidence-policy.js";

Deno.test("detects explicit email presence without returning the address", () => {
  const result = detectExplicitContactEvidence("Email me at buyer@example.in for the quotation.");
  if (!result.hasEmail || !result.hasAnyContact || result.hasIndianPhone) throw new Error("Email evidence flags incorrect");
  if ("email" in result || JSON.stringify(result).includes("buyer@example.in")) throw new Error("Contact value must never be returned");
});

Deno.test("detects explicit Indian mobile presence without returning the number", () => {
  const result = detectExplicitContactEvidence("Call 9876543210 after 5 pm.");
  if (!result.hasIndianPhone || !result.hasAnyContact) throw new Error("Phone evidence flags incorrect");
  if ("phone" in result || JSON.stringify(result).includes("9876543210")) throw new Error("Contact value must never be returned");
});

Deno.test("does not infer contact details from missing or vague contact language", () => {
  for (const text of ["Please DM me", "Contact details available on request", "", null]) {
    const result = detectExplicitContactEvidence(text);
    if (result.hasAnyContact || result.hasEmail || result.hasIndianPhone) throw new Error("Inferred contact evidence from vague text");
  }
});

Deno.test("every detected contact remains pending human verification", () => {
  const result = detectExplicitContactEvidence("buyer@example.in 9876543210");
  if (result.verificationStatus !== "manual_verification_required" || result.policy !== "source_presence_only_no_contact_extraction") {
    throw new Error("Contact evidence must remain unverified");
  }
});
