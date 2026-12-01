const GENERIC = new Set(["service","services","business","businesses","shop","shops","store","stores","company","companies","local","agency","agencies","pune","india","best","top","product","products","marketing","retail","retailer","retailers"]);
export const isGenericBusinessTerm = (value) => GENERIC.has(String(value || "").toLowerCase().trim());
export const cleanBusinessTerms = (terms = []) => [...new Set(terms.map((value) => String(value || "").trim().toLowerCase()).filter((term) => term.length >= 3 && !isGenericBusinessTerm(term)))];
export function chooseBusinessCategory(niche, businessType, services = []) {
  const candidates = [niche, businessType, ...services].map((value) => String(value || "").trim()).filter(Boolean);
  return candidates.find((value) => !isGenericBusinessTerm(value)) || candidates[0] || "local business";
}

// Growth Engine v3: 18 buyer-intent lanes (English + Hindi), rotated by the worker
// so each scan uses only a small batch while the complete catalog is covered.
export function buildDiscoveryQueries(category, area, terms = []) {
  const categoryIsGeneric = isGenericBusinessTerm(category);
  const safeCategory = categoryIsGeneric ? "local business" : String(category || "local business").trim();
  const safeArea = String(area || "India").trim();
  const main = cleanBusinessTerms(terms).slice(0, 4);
  // If the business profile contains no useful niche/service terms, use one safe broad query.
  if (categoryIsGeneric && main.length === 0) {
    return [`"${safeArea}" local business (looking for OR recommendation OR quote OR availability) -agency -consultant`];
  }
  const termsPhrase = main.length ? main.map((term) => `"${term}"`).join(" OR ") : `"${safeCategory}"`;
  const exclusion = " -agency -agencies -marketing agency -digital marketing company -advertising agency -SEO agency -social media agency -marketing freelancer -consultant -consultants";
  const base = `"${safeCategory}" "${safeArea}"`;
  const lanes = [
    `${base} (looking for OR need OR hire) quote`,
    `${base} (buy OR purchase) ${termsPhrase}`,
    `${base} anyone recommend ${termsPhrase}`,
    `${base} "chahiye" ${termsPhrase}`,
    `${base} "मुझे चाहिए" ${termsPhrase}`,
    `${base} availability booking ${termsPhrase}`,
    `${base} urgent today ${termsPhrase}`,
    `${base} vendor supplier ${termsPhrase}`,
    `${base} planning renovation ${termsPhrase}`,
    `${base} budget compare quote ${termsPhrase}`,
    `${base} "price list" "contact" ${termsPhrase}`,
    `${base} "where can I buy" ${termsPhrase}`,
    `${base} "need a" "near me" ${termsPhrase}`,
    `${base} "looking to book" "available" ${termsPhrase}`,
    `${base} "best price" "quotation" ${termsPhrase}`,
    `${base} "कहाँ मिलेगा" OR "कौन देगा" ${termsPhrase}`,
    `${base} "आज चाहिए" OR "तुरंत चाहिए" ${termsPhrase}`,
    `${base} "recommendation" "local supplier" ${termsPhrase}`
  ];
  return [...new Set(lanes.map((query) => (query + exclusion).replace(/\s+/g, " ").trim()))].slice(0, 18);
}

// Deterministic circular rotation supports scheduled batches and reproducible tests.
export function rotateDiscoveryQueries(queries, seed = 0, limit = 3) {
 const list=[...queries]; if(!list.length)return [];
 const start=Math.abs(Number(seed)||0)%list.length;
 const rotated=[...list.slice(start),...list.slice(0,start)];
 return rotated.slice(0,Math.max(1,Math.min(Number(limit)||3,list.length)));
}
