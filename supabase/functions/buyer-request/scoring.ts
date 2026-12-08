const hasExplicitBudget = (value: string) => {
  const text = value.trim().toLowerCase();
  if (!text) return false;
  return /^\s*(?:(?:₹|rs\\.?|inr)\\s*)?\\d[\\d,]*(?:\\.\\d+)?\\s*(?:k|thousand|lakh|lac|crore)?\\s*$/i.test(text) ||
    /(?:₹|rs\\.?\\s*|inr\\s*)\\s*\\d/i.test(text) ||
    /\b\d[\d,]*(?:\.\d+)?\s*(?:k|thousand|lakh|lac|crore)\b/i.test(text) ||
    /\b\d[\d,]*(?:\s*(?:-|–|to)\s*₹?\s*\d[\d,]*)\b/i.test(text);
};

const hasExplicitTimeline = (value: string) => {
  const text = value.trim().toLowerCase();
  if (!text) return false;
  return /\b(today|tonight|tomorrow|asap|immediately|urgent|this week|next week|this month|next month|within\s+\d+\s+(?:hours?|days?|weeks?|months?)|in\s+\d+\s+(?:hours?|days?|weeks?|months?)|by\s+\d{1,2}(?:st|nd|rd|th)?(?:\s+[a-z]+)?|flexible|anytime)\b/i.test(text) ||
    /\b(aaj|kal|abhi|jaldi)\b|आज|कल|अभी|जल्दी/i.test(text);
};

const hasExplicitQuantity = (text: string) =>
  /\b(?:qty|quantity)\s*[:=-]?\s*\d+\b/i.test(text) ||
  /\b\d[\d,]*(?:\s+[a-z-]+){0,2}\s+(?:pcs?|pieces?|units?|sets?|nos?\.?|chairs?|tables?|rooms?|flats?|beds?|kg|kgs|grams?|litres?|liters?|metres?|meters?|sq\.?\s*ft|sqft|sq\.?\s*m|sqmt|boxes?|packs?|people|persons?)\b/i.test(text);

export function scoreBuyerRequest(requirement: string, budget = "", timeline = "") {
  const text = requirement.toLowerCase().normalize("NFKC");
  let score = 45;
  const reasons: string[] = ["Customer submitted a specific requirement"];
  if (/\b(buy|purchase|order|need|looking for|hire|book|rent|repair|install|quote|quotation|chahiye|lena hai|kharid|banwana|karwana)\b|चाहिए|खरीदना|लेना है|बनवाना|करवाना/i.test(text)) {
    score += 18;
    reasons.push("Direct buying or service intent");
  }
  if (hasExplicitBudget(budget)) {
    score += 10;
    reasons.push("Usable budget amount provided");
  }
  if (hasExplicitTimeline(timeline)) {
    score += 8;
    reasons.push("Specific response timeline provided");
  }
  if (/\b(urgent|today|tomorrow|asap|this week|immediately|aaj|abhi|jaldi)\b|आज|तुरंत|अभी|जल्दी/i.test(text + " " + timeline)) {
    score += 8;
    reasons.push("Urgency mentioned");
  }
  if (hasExplicitQuantity(text)) {
    score += 4;
    reasons.push("Explicit quantity or measurable requirement");
  }
  return { score: Math.min(score, 95), reasons };
}
