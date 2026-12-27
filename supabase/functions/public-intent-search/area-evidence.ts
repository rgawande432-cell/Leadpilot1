const normalizeAreaText = (value: unknown) =>
  String(value ?? "").normalize("NFKC").toLocaleLowerCase("en-IN").replace(/[.,;|]/g, " ").replace(/\s+/g, " ").trim();

const isWordCharacter = (value: string) => /[\p{L}\p{N}]/u.test(value);

function hasWholeLocationTerm(text: string, term: string): boolean {
  if (!term) return false;
  let index = text.indexOf(term);
  while (index !== -1) {
    const before = Array.from(text.slice(0, index)).at(-1) ?? "";
    const after = Array.from(text.slice(index + term.length))[0] ?? "";
    if (!isWordCharacter(before) && !isWordCharacter(after)) return true;
    index = text.indexOf(term, index + 1);
  }
  return false;
}

const CITY_TEXT_ALIASES: Record<string, string[]> = {
  pune: ["पुणे", "पुण्यात"],
};

/**
 * Match the configured city, not any token in its state/country suffix.
 * Pune aliases are explicit source-text evidence, never query-derived.
 */
export function matchesRequestedArea(sourceText: unknown, requestedArea: unknown): boolean {
  const text = normalizeAreaText(sourceText);
  const parts = String(requestedArea ?? "").split(",").map((part) => normalizeAreaText(part)).filter(Boolean);
  const city = parts[0] ?? "";
  if (hasWholeLocationTerm(text, city)) return true;
  return (CITY_TEXT_ALIASES[city] ?? []).some((alias) => hasWholeLocationTerm(text, normalizeAreaText(alias)));
}
