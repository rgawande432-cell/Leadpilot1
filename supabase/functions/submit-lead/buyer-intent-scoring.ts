export function scoreLead(message: string, phone: string, email: string) {
  const text = message.toLowerCase().normalize("NFKC").replace(/\s+/g, " ").trim();
  const breakdown: Record<string, number> = {};
  const reasons: string[] = [];
  const has = (pattern: RegExp) => pattern.test(text);
  const directIntent = has(/\b(looking for|searching for|need (?:a|an|some|to buy|to hire|to book|help finding)|need\s+\d+|need\s+(?!information|details|help|support)[a-z][a-z-]+|want (?:a|an|some)|want to (?:buy|purchase|hire|book|rent)|ready to buy|planning to buy|purchase|buying|buy|order|book(?:ing)?|hire|rent(?:al)?|lease|repair|fix|install|renovat(?:e|ion)|construct(?:ion)?|build(?:er|ing)?|request(?:ing)? (?:a )?(?:quote|quotation)|quote for|quotation for|estimate for|price (?:for|of)|cost of|budget for|available for|admission|enrol(?:l)?|chahiye|mujhe chahiye|lena hai|leni hai|lena chahta|kharid(?:na|ni|ne) hai|khareed(?:na|ni|ne) hai|banwana hai|karwana hai|kiraye par|booking chahiye|repair karwana|service karwani|rate chahiye|kitne ka|kitne ki|quotation chahiye)\b|मुझे चाहिए|चाहिए|खरीदना है|खरीदनी है|लेना है|लेनी है|बनवाना है|करवाना है|किराये पर|किराए पर|मरम्मत करवानी|बुकिंग चाहिए|कोटेशन चाहिए|कीमत बताएं|दाम बताएं|रेट बताएं|बजट है/i);
  const budget = has(/(\b(budget|under|within|around|upto|up to|price range|₹|rs\.?\s*\d|inr\s*\d|\d[,.]?\d*\s*(?:k|lakh|lac|crore))\b|बजट|₹)/i);
  const urgency = has(/\b(urgent|urgently|asap|immediately|today|tomorrow|this week|within \d+ days|emergency|aaj|abhi|jaldi|turant)\b|तुरंत|आज ही|अभी|जल्दी|आपातकाल/i);
  const timeline = has(/\b(today|tomorrow|this week|next week|within \d+ days|by \d{1,2}\s*(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|before)\b|आज|कल|इस हफ्ते|अगले हफ्ते/i);
  const quantity = has(/\b(\d+\s*(?:pcs?|pieces?|units?|sets?|nos?\.?|qty|quantity|sq\.?\s*ft|sqft|people|rooms?|flats?|months?|years?|kg|tons?))\b|\b(bulk|wholesale|multiple|quantity)\b|\d+\s*(?:पीस|नग|किलो|टन)/i);
  const specificity = text.length >= 45 && has(/\b(for my|for our|need it for|looking for a|looking for an|product|model|size|brand|service|home|office|shop|business|project|house|flat|car|phone|laptop|wedding|event|repair|installation|construction|renovation)\b|मेरे लिए|घर|दुकान|ऑफिस|प्रोजेक्ट|साइज|मॉडल/i);
  const location = has(/\b(in|at|near|around|from)\s+[a-z][a-z .-]{2,35}\b|\b(pune|mumbai|delhi|bengaluru|bangalore|hyderabad|chennai|kolkata|nagpur|nashik|thane|india)\b|में चाहिए|के पास|यहाँ|यहां/i);
  if (directIntent) { breakdown.direct_buying_intent = 35; reasons.push("Direct buying, hiring, booking or service requirement detected"); }
  if (budget) { breakdown.budget_signal = 15; reasons.push("Budget or price range mentioned"); }
  if (urgency) { breakdown.urgency = 12; reasons.push("Urgent requirement detected"); }
  if (timeline) { breakdown.timeline = 8; reasons.push("Purchase or service timeline mentioned"); }
  if (quantity) { breakdown.quantity = 8; reasons.push("Quantity or scope mentioned"); }
  if (specificity) { breakdown.requirement_detail = 10; reasons.push("Specific product, service or use case described"); }
  if (location) { breakdown.location_context = 5; reasons.push("Location context mentioned"); }
  if (text.length >= 35) { breakdown.message_detail = 4; reasons.push("Useful requirement detail provided"); }
  if (phone) { breakdown.phone_contactability = 5; reasons.push("Phone contact provided"); }
  if (email) { breakdown.email_contactability = 3; reasons.push("Email contact provided"); }
  let score = Object.values(breakdown).reduce((sum, value) => sum + value, 0);
  // Contact details or a long generic message must never turn into a high-intent buyer.
  if (!directIntent) score = Math.min(score, 39);
  score = Math.min(score, 100);
  const priority = score >= 70 ? "High" : score >= 40 ? "Medium" : "Low";
  const intentLevel = directIntent ? (score >= 70 ? "Strong buying signals" : "Buying intent detected") : "Intent not established";
  return {
    score, priority, intentLevel, breakdown, reasons,
    buyerIntentDetected: directIntent,
    disclaimer: "Evidence-based heuristic priority from the customer's submitted message; not a verified purchase or conversion probability."
  };
}
