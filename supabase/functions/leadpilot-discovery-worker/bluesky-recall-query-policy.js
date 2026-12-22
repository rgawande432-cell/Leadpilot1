const GENERIC = new Set(["service","services","business","businesses","shop","shops","store","stores","company","companies","local","agency","agencies","pune","india","best","top","product","products"]);
const clean = (value) => String(value || "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}₹ -]+/gu," ").replace(/\s+/g," ").trim().slice(0,90);
const unique = (values) => [...new Set(values.map(clean).filter(value => value.length >= 3 && value.length <= 90))];

/**
 * High-recall public-post queries for Bluesky's full-text search.
 * Location is deliberately not embedded: the worker independently requires
 * location evidence in the post text before a candidate can qualify.
 */
export function buildBlueskyRecallQueries(category, terms = [], services = []) {
  const context = [category, ...(Array.isArray(terms) ? terms : []), ...(Array.isArray(services) ? services : [])].map(clean).join(" ");
  // This worker is strictly B2C: never generate supplier, wholesale, manufacturer,
  // distributor, industrial or bulk-procurement queries. Those are B2B workflows.
  if (/manufactur|wholesale|supplier|vendor|distributor|industrial|raw material|bulk|b2b|procurement/.test(context)) return [];

  const specificTerms = unique([...(Array.isArray(terms) ? terms : []), ...(Array.isArray(services) ? services : []), category])
    .filter(term => !GENERIC.has(term))
    .slice(0, 3);
  const subject = specificTerms[0] || clean(category) || "local service";
  let queries = [
    "looking for " + subject,
    "need " + subject,
    "recommend " + subject,
    "quote for " + subject,
    "price of " + subject,
    "want to buy " + subject,
  ];

  // Residential developers need home-purchase intent, not contractor/labour searches.
  // The worker passes the normalized business category plus profile keywords/services.
  if (/real estate|property sales|property developer|residential property|property development|development of flats|flat development/.test(context)) {
    queries = [
      "looking to buy a flat",
      "need a 2bhk flat within budget",
      "looking for a 2bhk apartment",
      "want to purchase a residential flat",
      "looking for a 3bhk home in my budget",
      "ready possession flat required",
      "request a residential property site visit",
      "घर खरीदना है",
      "मुझे फ्लैट चाहिए",
      "मुझे 2bhk चाहिए",
      "घर घ्यायचे आहे",
      "मला 2bhk फ्लॅट पाहिजे",
      "2bhk flat pahije",
      "ghar ghaycha aahe",
      "flat kharedi karaycha aahe",
      "घरासाठी फ्लॅट खरेदी करायचा आहे",
    ];
  } else if (/construct|builder|contractor|civil|house|home building|renovat/.test(context)) {
    queries = [
      "need builder",
      "need contractor",
      "home construction quote",
      "house renovation",
      "looking for builder",
      "ghar banwana hai",
      "ghar bandhaycha aahe",
      "मकान बनवाना है",
      "घर बांधायचे आहे",
      "घर बांधायचं आहे",
      "construction estimate",
      "home builder recommendation",
    ];
  } else if (/digital marketing|social media|seo|google ads|ppc|lead generation|branding|advertis|marketing agency/.test(context)) {
    queries = [
      "need digital marketing",
      "looking for SEO",
      "SEO expert",
      "social media manager",
      "Google Ads manager",
      "digital marketing agency",
      "SEO quotation",
      "marketing agency recommendation",
      "digital marketing chahiye",
      "मुझे SEO चाहिए",
      "मला digital marketing पाहिजे",
      "need leads marketing help",
    ];
  } else if (/shoe|footwear|sneaker|sandals|slipper/.test(context)) {
    queries = [
      "looking to buy shoes",
      "need running shoes",
      "sports shoes budget",
      "recommend footwear shop",
      "price of sneakers",
      "where to buy shoes",
      "जूते खरीदने हैं",
      "जूते चाहिए",
      "shoes chahiye",
      "need footwear",
    ];
  } else if (/manufactur|wholesale|supplier|vendor|distributor|industrial|raw material|bulk/.test(context)) {
    queries = [
      "need supplier " + subject,
      "looking for manufacturer " + subject,
      "bulk quotation " + subject,
      "wholesale source " + subject,
      "need distributor " + subject,
      "supplier recommendation " + subject,
    ];
  } else {
    queries = [
      "need " + subject,
      "looking for " + subject,
      "recommend " + subject,
      "quote for " + subject,
      "price of " + subject,
      "where to buy " + subject,
      "mujhe " + subject + " chahiye",
      "मुझे " + subject + " चाहिए",
      "मला " + subject + " पाहिजे",
      "need " + subject + " service",
      "looking to buy " + subject,
      "recommend a " + subject,
    ];
  }

  return unique(queries).slice(0, 16);
}

/** Deterministic bounded rotation so scans explore query lanes over time. */
export function selectBlueskyRecallQueries(queries, seed = 0, limit = 3) {
  const list = unique(Array.isArray(queries) ? queries : []);
  if (!list.length) return [];
  const safeLimit = Math.max(1, Math.min(6, Math.floor(Number(limit) || 3)));
  const rawSeed = Math.floor(Number(seed) || 0);
  const offset = ((rawSeed % list.length) + list.length) % list.length;
  const rotated = [...list.slice(offset), ...list.slice(0, offset)];
  return rotated.slice(0, Math.min(safeLimit, list.length));
}
