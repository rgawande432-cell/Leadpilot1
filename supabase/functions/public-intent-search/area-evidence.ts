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

/**
 * Match the configured city, not any token in its state/country suffix.
 * E.g. "Maharashtra" alone is not locality evidence for "Pune, Maharashtra".
 */
export function matchesRequestedArea(sourceText: unknown, requestedArea: unknown): boolean {
  const text = normalizeAreaText(sourceText);
  const parts = String(requestedArea ?? "").split(",").map((part) => normalizeAreaText(part)).filter(Boolean);
  const city = parts[0] ?? "";
  return hasWholeLocationTerm(text, city);
}
