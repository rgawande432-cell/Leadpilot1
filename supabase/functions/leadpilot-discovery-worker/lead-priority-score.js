/**
 * Rank already-qualified buyer prospects using only explicit words in the source.
 * This is a review-priority score, not a qualification gate and not a prediction.
 */
const patterns = {
  urgency: /\b(?:urgent(?:ly)?|asap|immediately|right away|today|by tomorrow|this week)\b/i,
  budget: /(?:₹|\brs\.?\s?\d|\binr\s?\d|\bbudget\s*(?:of|is|around|under|below|between)?\s*(?:₹|rs\.?\s*)?\d)/i,
  nearTerm: /\b(?:within\s*(?:the\s*)?(?:next\s*)?(?:7|seven|14|fourteen|15|fifteen|30|thirty)\s*days?|(?:next|this)\s*(?:week|month)|in\s*(?:a\s*)?(?:week|fortnight|month)|by\s*(?:this\s*)?(?:week|month))\b/i,
  quantity: /\b\d[\d,]*(?:\.\d+)?\s*(?:units?|pieces?|pcs?|sets?|pairs?|dozen|kg|kgs|tons?|tonnes?|litres?|liters?|boxes?| cartons?|orders?)\b|\b(?:bulk order|wholesale quantity|large quantity|in bulk)\b/i,
  purchaseAction: /\b(?:ready to buy|ready to purchase|want to order|place an order|looking to buy|planning to purchase|need to hire|ready to hire|book a service|request(?:ing)? a quote|need a quotation)\b/i,
};

export function calculateLeadPriorityScore({ text = "", baseScore = 0 } = {}) {
  const source = String(text || "").slice(0, 4000);
  const base = Math.max(0, Math.min(100, Math.round(Number(baseScore) || 0)));
  const signals = [];
  let bonus = 0;

  const add = (key, points, label) => {
    if (patterns[key].test(source)) {
      bonus += points;
      signals.push({ key, points, label });
    }
  };

  add("urgency", 12, "Explicit urgency");
  add("budget", 8, "Explicit budget or price");
  add("nearTerm", 8, "Near-term buying timeline");
  add("quantity", 10, "Explicit quantity");
  add("purchaseAction", 6, "Direct purchase or hiring action");

  return {
    qualificationScore: base,
    priorityScore: Math.min(100, base + bonus),
    bonus: Math.min(100 - base, bonus),
    signals,
    signalKeys: signals.map((signal) => signal.key),
  };
}
