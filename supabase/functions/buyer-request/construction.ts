const UNIT_RULES: Record<string, string[]> = {
  cement: ["bags", "metric tons", "truck loads"],
  "tmt steel": ["kg", "metric tons", "truck loads"],
  bricks: ["pieces", "truck loads"],
  sand: ["cubic feet", "cubic metres", "truck loads"],
  aggregate: ["cubic feet", "cubic metres", "truck loads"],
  "ready-mix concrete": ["cubic metres", "truck loads"],
  "concrete / aac blocks": ["pieces", "truck loads"],
  "other construction material": ["bags", "kg", "metric tons", "pieces", "cubic feet", "cubic metres", "truck loads"],
};
const normalize = (value: string) => value.normalize("NFKC").trim().toLowerCase().replace(/\\s+/g, " ");

export function validateConstructionPurchase(category: string, quantity: string, unit: string) {
  const key = normalize(category);
  const allowedUnits = UNIT_RULES[key];
  if (!allowedUnits) return { valid: false, reason: "Choose a supported construction material." };
  const numeric = Number(quantity.replace(/,/g, ""));
  if (!Number.isFinite(numeric) || numeric <= 0 || numeric > 100000000) {
    return { valid: false, reason: "Enter a valid purchase quantity greater than zero." };
  }
  if (!allowedUnits.includes(normalize(unit))) {
    return { valid: false, reason: "Choose a unit that matches the selected material." };
  }
  return { valid: true, reason: "" };
}
