export function hasMeaningfulBuyerCategory(value: string): boolean {
  const terms = value.normalize("NFKC").match(/[\\p{L}\\p{N}]+/gu) ?? [];
  return terms.some((term) => Array.from(term).length >= 2);
}
