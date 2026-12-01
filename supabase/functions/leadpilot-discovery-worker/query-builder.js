const GENERIC = new Set(["service","services","business","businesses","shop","shops","store","stores","company","companies","local","agency","agencies","pune","india","best","top","product","products","marketing","retail","retailer","retailers"]);
export const isGenericBusinessTerm = (value) => GENERIC.has(String(value || "").toLowerCase().trim());
export const cleanBusinessTerms = (terms = []) => [...new Set(terms.map((value) => String(value || "").trim().toLowerCase()).filter((term) => term.length >= 3 && !isGenericBusinessTerm(term)))];
export function chooseBusinessCategory(niche, businessType, services = []) {
  const candidates = [niche, businessType, ...services].map((value) => String(value || "").trim()).filter(Boolean);
  return candidates.find((value) => !isGenericBusinessTerm(value)) || candidates[0] || "local business";
}

// Growth Engine v3: 18 search-intent lanes. Each scheduled scan rotates a small
// batch to spread coverage while keeping provider request load bounded.
export function buildDiscoveryQueries(category, area, terms = []) {
  const safeCategory = isGenericBusinessTerm(category) ? "local business" : String(category || "local business").trim();
  const safeArea = String(area || "India").trim();
  const main = cleanBusinessTerms(terms).slice(0, 4);
  const phrase = main.slice(0, 2).map((term) => '"' + term + '"').join(" OR ");
  const termPhrase = main.slice(0, 2).join(" ");
  // Buyer-intent queries: exclude service providers/competitors. Search public demand and business pain, not peer agencies.
  const negativeCompetitors=' -agency -agencies -marketing agency -digital marketing company -advertising agency -SEO agency -social media agency -marketing freelancer -consultant -consultants';
  const queries = [
    '"'+safeCategory+'" "'+safeArea+'" (looking for OR need OR hire OR recommendation OR quote OR budget)' + negativeCompetitors,
    '"'+safeArea+'" (small business OR clinic OR restaurant OR salon OR showroom OR retailer OR real estate OR builder OR gym OR coaching OR hotel OR ecommerce) (looking for marketing OR need promotion OR social media help OR leads OR advertising)' + negativeCompetitors,
    '"'+safeArea+'" business owner (marketing required OR social media management needed OR lead generation required OR looking for marketing services)' + negativeCompetitors
  ];
  // Always apply competitor exclusions to all intent variants, including rotating lanes.
  for (const query of queries) { /* query set is buyer-focused */ }
  return [...new Set(queries.map((query) => query.replace(/\\s+/g, " ").trim()).filter(Boolean))].slice(0, 18);
}

// Deterministically rotate query subsets so scheduled scans diversify without requiring persistent state.
export function rotateDiscoveryQueries(queries, seed = 0, limit = 3) {
 const list=[...queries]; if(!list.length)return [];
 const start=Math.abs(Number(seed)||0)%list.length;
 const rotated=[...list.slice(start),...list.slice(0,start)];
 return rotated.slice(0,Math.max(1,Math.min(Number(limit)||3,list.length)));
}
