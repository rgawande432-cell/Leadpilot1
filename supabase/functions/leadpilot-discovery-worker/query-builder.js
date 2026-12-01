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
  // LeadPilot v21: Search for BUYERS of the configured service, not peer agencies/competitors.
  const negativeCompetitors=' -agency -agencies -marketing agency -digital marketing company -advertising agency -SEO agency -social media agency -marketing freelancer';
  const queries = [
    '"' + safeCategory + '" "' + safeArea + '" (looking for OR need OR hire OR quote OR budget OR recommendation)' + negativeCompetitors,
    '"' + safeArea + '" (clinic OR restaurant OR salon OR showroom OR retailer OR real estate OR builder OR gym OR coaching OR hotel OR ecommerce) (need marketing OR digital marketing OR social media OR advertising OR lead generation OR website promotion)' + negativeCompetitors,
    '"' + safeArea + '" business owner (looking for marketing OR marketing services required OR social media management OR lead generation agency)' + negativeCompetitors
  ];
  if (phrase) {
    queries.push('(' + phrase + ') "' + safeArea + '" (looking for OR need OR recommend OR quote OR price OR hire)');
    queries.push('(' + phrase + ') "' + safeArea + '" (buy OR purchase OR want OR interested OR enquiry OR inquiry)');
    queries.push('(' + phrase + ') "' + safeArea + '" (anyone recommend OR recommendation OR suggest OR trusted)');
    queries.push('(' + phrase + ') "' + safeArea + '" (chahiye OR kahan OR kharid OR recommendation OR quotation)');
    queries.push('(' + phrase + ') "' + safeArea + '" (मुझे चाहिए OR कहाँ मिलेगा OR खरीदना OR सुझाव)');
    queries.push('"' + safeCategory + '" "' + safeArea + '" (available OR availability OR booking OR appointment)');
    queries.push('"' + safeCategory + '" "' + safeArea + '" (estimate OR quotation OR quote OR price OR cost)');
    queries.push('"' + safeCategory + '" "' + safeArea + '" (urgent OR today OR this week OR immediately OR required)');
    queries.push('"' + safeCategory + '" "' + safeArea + '" (vendor OR supplier OR provider OR dealer)');
    if (termPhrase) queries.push('"' + termPhrase + '" "' + safeArea + '" (where to buy OR looking for OR need OR hire)');
    queries.push('"' + safeCategory + '" "' + safeArea + '" (new project OR upcoming OR planning OR renovation OR setup)');
    queries.push('"' + safeCategory + '" "' + safeArea + '" (budget OR affordable OR compare OR shortlist)');
    queries.push('"' + safeCategory + '" "' + safeArea + '" (want to buy OR buying OR purchase requirement)');
    queries.push('"' + safeCategory + '" "' + safeArea + '" (recommendation OR personal experience OR trusted)');
    queries.push('"' + safeCategory + '" "' + safeArea + '" (contact OR call OR WhatsApp OR message)');
    queries.push('"' + safeCategory + '" "' + safeArea + '" (book now OR appointment needed OR available slot)');
    queries.push('"' + safeCategory + '" "' + safeArea + '" (dealer needed OR distributorship OR wholesale requirement)');
    queries.push('"' + safeCategory + '" "' + safeArea + '" (near me OR nearby OR local provider OR local shop)');
  }
  return [...new Set(queries.map((query) => query.replace(/\\s+/g, " ").trim()).filter(Boolean))].slice(0, 18);
}

// Deterministically rotate query subsets so scheduled scans diversify without requiring persistent state.
export function rotateDiscoveryQueries(queries, seed = 0, limit = 3) {
 const list=[...queries]; if(!list.length)return [];
 const start=Math.abs(Number(seed)||0)%list.length;
 const rotated=[...list.slice(start),...list.slice(0,start)];
 return rotated.slice(0,Math.max(1,Math.min(Number(limit)||3,list.length)));
}
