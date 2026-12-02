export function scoreBuyerRequest(requirement: string, budget = "", timeline = "") {
  const text = requirement.toLowerCase().normalize("NFKC");
  let score = 45;
  const reasons: string[] = ["Customer submitted a specific requirement"];
  if (/\b(buy|purchase|order|need|looking for|hire|book|rent|repair|install|quote|quotation|chahiye|lena hai|kharid|banwana|karwana)\b|चाहिए|खरीदना|लेना है|बनवाना|करवाना/i.test(text)) {
    score += 18; reasons.push("Direct buying or service intent");
  }
  if (budget) { score += 10; reasons.push("Budget provided"); }
  if (timeline) { score += 8; reasons.push("Timeline provided"); }
  if (/\b(urgent|today|tomorrow|asap|this week|immediately|aaj|abhi|jaldi)\b|आज|तुरंत|अभी|जल्दी/i.test(text + " " + timeline)) {
    score += 8; reasons.push("Urgency mentioned");
  }
  if (/\b\d+\b/.test(text)) { score += 4; reasons.push("Quantity or measurable detail present"); }
  if (text.length >= 80) score += 5;
  return { score: Math.min(score, 95), reasons };
}
