export const norm = (value) => String(value || "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 1000);

const generic = new Set(["service","services","business","businesses","shop","shops","store","stores","company","companies","local","agency","agencies","pune","india","best","top","product","products"]);

export function classify(text, terms, area, dateValue = "", queryAreaContext = false) {
  const normalized = norm(text);
  const matched = (terms || []).filter((term) => term && norm(term).length >= 3 && !generic.has(norm(term)) && normalized.includes(norm(term))).slice(0, 8);
  const competitor = /(digital marketing agency|marketing agency|seo agency|advertising agency|social media agency|marketing freelancer|marketing services provider|agency directory|agencies in|top \d+ agencies|best .* agencies)/i.test(normalized);\n  const explicit = /(looking for|searching for|need\s+(?:(?:a|an|some)\s+)?(?:\w[\w -]{2,40})|want (?:to buy|to hire|a|an)|buy(ing)?|purchase|hire|book (?:a|an)|request(?:ing)? (?:a|for)|seeking|quotation|quote (?:for|from)|price (?:for|of)|cost of|inquiry|enquir(?:y|ies)|chahiye|kharid(?:n|na|ni)|mangwana|खरीदना|खरीदनी|खरीदने|मुझे .* चाहिए|भाड़े पर|बुक करना|कोटेशन|कीमत|दाम)/i.test(normalized);
  const question = /(where can i (?:buy|find|get|book|hire)|where to (?:buy|find|get)|anyone (?:know|recommend)|can anyone recommend|any recommendations|recommend (?:a|an|some)|suggest (?:a|an|some)|which (?:shop|store|provider|service)|how much (?:does|is|are)|price (?:for|of)|quote for|kahan milega|kaha milega|kahan se (?:buy|kharid)|कहाँ मिलेगा|कहां मिलेगा|कहाँ खरीद|कहां खरीद|कौन (?:सा|सी)|किससे (?:खरीद|मिलेगा)|कितने (?:का|की)|कितना (?:है|पड़ेगा)|कोई (?:दुकान|सुझाव|रिकमेंड))/i.test(normalized);
  const nonBuyerNews = /(breaking news|disrupt|affected|rail block|train service|traffic (?:update|news)|weather (?:update|news)|election|incident|announced|announcement|report|update|launch(?:ed)?|opens?|closes?|inaugurat|festival|event|cricket|sports|accident|strike|protest|market report|industry news|case study|success story|trend(?:s)?|what is|explained|definition)/i.test(normalized);
  const editorial = /(top\s*\d+|best\s*\d+|list of|guide to|how to|tips for|review of|comparison|ranked|directory|agencies in|market report|industry news|case study|success story|trend(?:s)?|what is|explained|definition)/i.test(normalized);
  const areaNorm = norm(area);
  const areaTokens = areaNorm.split(/[^a-z0-9]+/).filter((token) => token.length >= 3);
  const areaInEvidence = !!areaNorm && (normalized.includes(areaNorm) || areaTokens.some((token) => normalized.includes(token)));
  const areaMatch = areaInEvidence || (!!areaNorm && queryAreaContext);
  let fresh = true;
  if (dateValue) {
    const parsed = Date.parse(dateValue);
    if (Number.isFinite(parsed)) {
      const age = Date.now() - parsed;
      fresh = age >= 0 && age <= 21 * 24 * 60 * 60 * 1000;
    }
  }
  const hasBusinessMatch = matched.length > 0;
  const explicitIntent = explicit && hasBusinessMatch && !competitor && !nonBuyerNews && !editorial && fresh && areaMatch;
  const questionIntent = question && hasBusinessMatch && !competitor && !nonBuyerNews && !editorial && fresh && areaMatch;
  const intent = explicitIntent ? "explicit" : questionIntent ? "question" : "research";
  let score = intent === "explicit" ? 75 : intent === "question" ? 68 : 0;
  score += Math.min(16, matched.length * 8) + (areaInEvidence ? 10 : (areaMatch ? 6 : 0)) + (normalized.length > 100 ? 5 : 0) + (fresh ? 5 : 0);
  if (competitor || editorial || nonBuyerNews || !fresh || !hasBusinessMatch || !areaMatch) score = 0;
  return { intent, score, matched, areaMatch, areaInEvidence, competitor, editorial, nonBuyerNews, explicitIntent, questionIntent, fresh, hasBusinessMatch };
}
