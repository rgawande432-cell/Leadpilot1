export function hasMeaningfulBuyerCategory(value: string): boolean {
  const terms = value.normalize("NFKC").match(/[\p{L}\p{N}]+/gu) ?? [];
  return terms.some((term) => Array.from(term).length >= 2);
}

export interface BuyerRequestValidationInput {
  category: string;
  location: string;
  requirement: string;
  name: string;
  phone: string;
  email: string;
  consent: unknown;
  preferredContactMethod: string;
}

export interface BuyerRequestValidationError {
  status: 400 | 422;
  error: string;
}

/** Fail-closed public intake validation; it does not verify contact ownership or a completed purchase. */
export function validateBuyerRequestInput(input: BuyerRequestValidationInput): BuyerRequestValidationError | null {
  if (input.consent !== true) {
    return { status: 400, error: "Please agree to share your request with relevant opted-in businesses." };
  }
  if (!hasMeaningfulBuyerCategory(input.category) || input.location.length < 2 ||
      input.requirement.length < 15 || input.name.length < 2 || (!input.phone && !input.email)) {
    return { status: 400, error: "Please provide category, location, requirement, name and phone or email." };
  }
  if (
    (input.preferredContactMethod === "phone_call" || input.preferredContactMethod === "whatsapp") && !input.phone
  ) {
    return { status: 400, error: "The selected contact method requires a phone number." };
  }
  if (input.preferredContactMethod === "email" && !input.email) {
    return { status: 400, error: "The selected contact method requires an email address." };
  }
  const phoneDigits = input.phone.replace(/\D/g, "");
  if (input.phone && (!/^\+?[\d\s()-]{6,23}$/.test(input.phone) || phoneDigits.length < 7 || phoneDigits.length > 15)) {
    return { status: 400, error: "Please enter a valid phone number with 7 to 15 digits." };
  }
  if (input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) {
    return { status: 400, error: "Please enter a valid email address." };
  }
  if (/^(.)\1{19,}$/.test(input.requirement) ||
      (input.requirement.match(/https?:\/\//gi) || []).length > 2 ||
      /\b(casino|lottery|crypto giveaway|earn money fast|click here now)\b/i.test(input.requirement)) {
    return { status: 422, error: "This request could not pass our spam checks." };
  }
  return null;
}
