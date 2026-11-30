const GENERIC = new Set(["service","services","business","businesses","shop","shops","store","stores","company","companies","local","agency","agencies","pune","india","best","top","product","products","marketing","retail","retailer","retailers"]);
export const isGenericBusinessTerm = (value) => GENERIC.has(String(value || "").toLowerCase().trim());
export const cleanBusinessTerms = (terms = []) => [...new Set(terms.map((value) => String(value || "").trim().toLowerCase()).filter((term) => term.length >= 3 && !isGenericBusinessTerm(term)))];
export function chooseBusinessCategory(niche, businessType, services = []) {
  const candidates = [niche, businessType, ...services].map((value) => String(value || "").trim()).filter(Boolean);
  return candidates.find((value) => !isGenericBusinessTerm(value)) || candidates[0] || "local business";
}
export function buildDiscoveryQueries(category, area, terms = []) {
  const safeCategory = isGenericBusinessTerm(category) ? "local business" : String(category || "local business").trim();
  const safeArea = String(area || "India").trim();
  const main = cleanBusinessTerms(terms).slice(0, 4);
  const phrase = main.slice(0, 2).map((term) => '"' + term + '"').join(" OR ");
  const termPhrase = main.slice(0, 2).join(" ");
  const queries = ['"' + safeCategory + '" "' + safeArea + '"'];
  if (phrase) {
    queries.push('(' + phrase + ') "' + safeArea + '" (looking for OR need OR recommend OR quote OR price OR hire)');
    queries.push('(' + phrase + ') "' + safeArea + '" (chahiye OR kahan OR kharid OR recommendation OR quotation)');
    queries.push('"' + safeCategory + '" "' + safeArea + '" (available OR availability OR booking OR appointment OR estimate OR quotation)');
    queries.push('"' + safeCategory + '" "' + safeArea + '" (urgent OR today OR this week OR immediately OR required)');
    if (termPhrase) queries.push('"' + termPhrase + '" "' + safeArea + '" (anyone recommend OR where to buy OR vendor OR supplier OR provider)');
  }
  return [...new Set(queries.map((query) => query.replace(/\\s+/g, " ").trim()).filter(Boolean))].slice(0, 6);
}

// Deterministically rotate query subsets so scheduled scans diversify without requiring persistent state.
export function rotateDiscoveryQueries(queries, seed = 0, limit = 3) {
 const list=[...queries]; if(!list.length)return [];
 const start=Math.abs(Number(seed)||0)%list.length;
 const rotated=[...list.slice(start),...list.slice(0,start)];
 return rotated.slice(0,Math.max(1,Math.min(Number(limit)||3,list.length)));
}
