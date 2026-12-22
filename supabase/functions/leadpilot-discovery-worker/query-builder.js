const GENERIC = new Set(["service","services","business","businesses","shop","shops","store","stores","company","companies","local","agency","agencies","pune","india","best","top","product","products","marketing","retail","retailer","retailers"]);
export const isGenericBusinessTerm = (value) => GENERIC.has(String(value || "").toLowerCase().trim());
export const cleanBusinessTerms = (terms = []) => [...new Set(terms.map((value) => String(value || "").trim().toLowerCase()).filter((term) => term.length >= 3 && !isGenericBusinessTerm(term)))];
export function expandBuyerTerms(category,terms=[],services=[]){
 const text=[category,...terms,...services].map(v=>String(v||"").toLowerCase()).join(" ");
 const extras=[];
 const add=(...values)=>extras.push(...values);
 if(/digital marketing|social media|seo|google ads|ppc|lead generation|branding|advertis|marketing agency/.test(text))
  add("digital marketing","marketing agency","SEO","search engine optimization","social media marketing","social media manager","Google Ads","PPC","lead generation","branding","online marketing");
 if(/construct|builder|contractor|civil|house|home building|renovat|flat development/.test(text))
  add("builder","contractor","civil contractor","house construction","home construction","home builder","renovation","ghar banwana","ghar banane ke liye","मकान बनवाना","घर बनवाना","बांधकाम","घर बांधायचं","घर बांधायचे","बांधकामासाठी कॉन्ट्रॅक्टर","कंत्राटदार","बिल्डर","घर दुरुस्ती","नूतनीकरण","घर का निर्माण","मकान बनवाना है","निर्माण कार्य");
 if(/shoe|footwear|sneaker|sandals|slipper|जूता|चप्पल/.test(text))
  add("shoes","footwear","sneakers","sports shoes","running shoes","formal shoes","sandals","slippers","जूते","चप्पल");
 if(/fashion|apparel|clothing|garment|boutique|dress|साड़ी|कपड़े/.test(text))
  add("clothing","garments","fashion wear","women's clothing","men's clothing","kids clothing","boutique","saree","dress material","कपड़े","साड़ी");
 if(/mobile|smartphone|phone|laptop|computer|electronics|gadget/.test(text))
  add("mobile phone","smartphone","laptop","computer","electronics","mobile shop","phone repair","मोबाइल","लैपटॉप");
 if(/furniture|sofa|bed|wardrobe/.test(text))
  add("furniture","sofa","bed","wardrobe","modular kitchen","home furniture","interior design","फर्नीचर","सोफा");
 if(/appliance|refrigerator|fridge|washing machine|air conditioner|ac repair/.test(text))
  add("home appliances","refrigerator","washing machine","air conditioner","AC repair","appliance repair");
 if(/jewell|gold|diamond|silver/.test(text))
  add("jewellery","gold jewellery","silver jewellery","diamond ring","jewellery shop","सोने के गहने");
 if(/solar|solar panel|inverter/.test(text))
  add("solar panel","solar installation","rooftop solar","solar system","solar installer");
 if(/plumb|electrician|electrical|wiring/.test(text))
  add("plumber","plumbing service","electrician","electrical repair","house wiring");
 if(/tuition|coaching|classes|education|training|course/.test(text))
  add("tuition classes","coaching classes","home tutor","training institute","online classes");
 if(/salon|beauty|spa|parlour|parlor/.test(text))
  add("salon","beauty parlour","beauty salon","spa","hair stylist");
 if(/cater|food|restaurant|bakery|cake/.test(text))
  add("catering service","food order","restaurant","bakery","custom cake");
 if(/car repair|automobile|garage|vehicle service|bike repair/.test(text))
  add("car repair","bike repair","vehicle servicing","garage","mechanic");
 if(/water purifier|ro purifier|water filter|water treatment/.test(text))
  add("RO water purifier","water purifier installation","water filter","RO service","water purifier repair","AMC for water purifier");
 if(/cctv|surveillance|security camera|video camera/.test(text))
  add("CCTV camera","CCTV installation","security camera installation","surveillance system","CCTV repair","home security camera");
 if(/broadband|internet service|wifi|wi-fi|fiber internet/.test(text))
  add("broadband connection","fiber internet","WiFi installation","internet service provider","new internet connection","broadband plan");
 if(/interior design|interior designer|modular kitchen|home decor/.test(text))
  add("interior designer","home interior design","modular kitchen design","wardrobe design","living room interior","interior renovation");
 if(/appliance repair|refrigerator|fridge|washing machine|air conditioner|ac repair/.test(text))
  add("refrigerator repair","washing machine repair","AC repair service","appliance technician","home appliance service","appliance installation");
 return cleanBusinessTerms([...(terms||[]),...(services||[]),...extras]);
}
function isPropertySalesCategory(category) {
 return /real estate|property sales|property developer|residential real estate/i.test(String(category||""));
}
function isPropertySalesBusiness(niche,businessType,services=[],description="") {
 const profile=[niche,businessType,description].map(v=>String(v||"")).join(" ");
 const serviceText=(services||[]).map(v=>String(v||"")).join(" ");
 const propertyDevelopment=/real estate|property developer|property sales|residential real estate|development of flats|flat development|property development|sell(?:ing)? flats?/i.test(profile+" "+serviceText);
 return propertyDevelopment
  && /\b(flats?|apartments?|2bhk|3bhk|homes?|residential units?|development of flats)\b/i.test(serviceText);
}
function isResidentialPropertySalesIntent(category,terms=[],services=[]) {
 const text=[...(terms||[]),...(services||[])].map(v=>String(v||"")).join(" ");
 return isPropertySalesCategory(category)
  && /\b(flats?|apartments?|2bhk|3bhk|homes?|residential units?)\b/i.test(text);
}
export function normalizeSearchArea(area){
 const indiaStates=new Set(["andhra pradesh","arunachal pradesh","assam","bihar","chhattisgarh","goa","gujarat","haryana","himachal pradesh","jharkhand","karnataka","kerala","madhya pradesh","maharashtra","manipur","meghalaya","mizoram","nagaland","odisha","punjab","rajasthan","sikkim","tamil nadu","telangana","tripura","uttar pradesh","uttarakhand","west bengal","delhi","jammu and kashmir","ladakh","puducherry"]);
 const targets=String(area||"India").split(/[;|]/).map(value=>value.trim()).filter(Boolean);
 const normalized=targets.map(target=>{
  const parts=target.split(",").map(part=>part.trim()).filter(Boolean);
  const localParts=parts.filter(part=>!["india","bharat"].includes(part.toLowerCase())&&!indiaStates.has(part.toLowerCase()));
  return (localParts.slice(0,2).join(" ")||parts[0]||"India").replace(/\s+/g," ").trim();
 }).filter(Boolean);
 const unique=[...new Set(normalized)];
 return unique.length>1?"("+unique.map(value=>'"'+value.replace(/"/g,"")+'"').join(" OR ")+")":unique[0]||"India";
}
function buildPublicPostQueriesForArea(category,area,terms=[],services=[]){
 const text=[category,...(terms||[]),...(services||[])].map(v=>String(v||"").toLowerCase()).join(" ");
 if(/digital marketing|social media|seo|google ads|ppc|lead generation|branding|advertis|marketing agency/.test(text)) return [];
 const a=normalizeSearchArea(area);
 const clean=(queries)=>[...new Set(queries.map(q=>String(q).replace(/\s+/g," ").trim()))].slice(0,6);
 if(isResidentialPropertySalesIntent(category,terms,services))
  return clean([
   `${a} ("looking to buy a flat" OR "looking for an apartment" OR "need a 2BHK")`,
   `${a} ("looking for 3BHK" OR "buying a house" OR "flat recommendations")`,
   `${a} ("budget" OR "under budget") (flat OR apartment OR property) (looking OR buy)`,
   `${a} ("घर खरीदना है" OR "फ्लैट चाहिए" OR "मकान खरीदना है" OR "घर चाहिए")`,
   `${a} ("recommend a property" OR "suggest a project" OR "builder recommendation")`,
   `${a} ("ready to move" OR "resale flat") (looking OR need OR buy)`
  ]);
 if(/construct|builder|contractor|civil|house|home building|renovat/.test(text))
  return clean([
   `${a} ("looking for a builder" OR "need a contractor" OR "recommend a contractor")`,
   `${a} ("house construction" OR "home construction") (quotation OR estimate OR quote)`,
   `${a} ("ghar banwana hai" OR "ghar banane ke liye" OR "घर बनवाना है" OR "मकान बनवाना है")`,
   `${a} ("looking for a civil contractor" OR "need home renovation" OR "renovation contractor")`,
   `${a} ("planning to build my house" OR "want to construct my home")`,
   `${a} ("need a builder" OR "construction work") (recommend OR suggest OR quote)`
  ]);
 if(/real estate|property|flat|apartment|residential|housing/.test(text))
  return clean([
   `${a} ("looking to buy a flat" OR "looking for an apartment" OR "need a 2BHK")`,
   `${a} ("looking for 3BHK" OR "buying a house" OR "flat recommendations")`,
   `${a} ("budget" OR "under budget") (flat OR apartment OR property) (looking OR buy)`,
   `${a} ("घर खरीदना है" OR "फ्लैट चाहिए" OR "मकान खरीदना है" OR "घर चाहिए")`,
   `${a} ("recommend a property" OR "suggest a project" OR "builder recommendation")`,
   `${a} ("ready to move" OR "resale flat") (looking OR need OR buy)`
  ]);
 if(/water purifier|ro purifier|water filter|water treatment/.test(text))
  return clean([
   `${a} ("need RO water purifier installation" OR "looking for water purifier repair")`,
   `${a} ("need water filter service" OR "request water purifier AMC quotation")`,
   `${a} ("RO purifier price" OR "water purifier installation cost")`,
   `${a} ("मुझे RO चाहिए" OR "मला water purifier पाहिजे")`,
   `${a} ("water purifier service required" OR "need RO technician")`,
   `${a} ("looking to buy water purifier" OR "need a water filter")`
  ]);
 if(/cctv|surveillance|security camera|video camera/.test(text))
  return clean([
   `${a} ("need CCTV camera installation" OR "looking for CCTV repair service")`,
   `${a} ("request security camera installation quote" OR "need home surveillance")`,
   `${a} ("CCTV installation cost" OR "security camera quotation")`,
   `${a} ("मुझे CCTV लगवाना है" OR "मला CCTV installation पाहिजे")`,
   `${a} ("CCTV technician required" OR "need camera repair")`,
   `${a} ("looking to install CCTV at home" OR "need office CCTV")`
  ]);
 if(/broadband|internet service|wifi|wi-fi|fiber internet/.test(text))
  return clean([
   `${a} ("need a new broadband connection" OR "looking for fiber internet provider")`,
   `${a} ("request home WiFi installation" OR "need internet connection in my area")`,
   `${a} ("broadband plan price" OR "fiber connection quotation")`,
   `${a} ("मुझे broadband चाहिए" OR "मला internet connection पाहिजे")`,
   `${a} ("internet service required" OR "need WiFi technician")`,
   `${a} ("looking for broadband installation" OR "need a new fiber connection")`
  ]);
 if(/interior design|interior designer|modular kitchen|home decor/.test(text))
  return clean([
   `${a} ("looking for a home interior designer" OR "need modular kitchen quotation")`,
   `${a} ("request home renovation estimate" OR "need wardrobe design")`,
   `${a} ("interior design budget" OR "modular kitchen cost")`,
   `${a} ("मुझे interior designer चाहिए" OR "मला modular kitchen पाहिजे")`,
   `${a} ("interior designer required" OR "need home renovation quote")`,
   `${a} ("looking to redesign my home" OR "need living room interior")`
  ]);
 if(/appliance repair|refrigerator|fridge|washing machine|air conditioner|ac repair/.test(text))
  return clean([
   `${a} ("need refrigerator repair technician" OR "looking for washing machine repair")`,
   `${a} ("need AC repair service at home" OR "request home appliance repair")`,
   `${a} ("appliance repair cost" OR "AC service quotation")`,
   `${a} ("मुझे fridge repair चाहिए" OR "मला washing machine repair पाहिजे")`,
   `${a} ("appliance technician required" OR "need refrigerator service")`,
   `${a} ("looking for home appliance repair" OR "need AC technician")`
  ]);
 if(/digital marketing|social media|seo|google ads|ppc|lead generation|branding|advertis|marketing agency/.test(text))
  return clean([
   `${a} ("looking for a digital marketing agency" OR "need digital marketing")`,
   `${a} ("need SEO services" OR "looking for SEO expert" OR "looking for SEO help" OR "SEO agency recommendation")`,
   `${a} ("looking for social media manager" OR "need social media marketing")`,
   `${a} ("recommend a digital marketing agency" OR "suggest a marketing agency")`,
   `${a} ("need leads for my business" OR "want to grow my business") (marketing OR SEO)`,
   `${a} ("digital marketing services" OR "SEO services") (quotation OR budget OR price)`
  ]);
 const specific=(terms||[]).filter(t=>String(t||"").trim().length>=3&&!isGenericBusinessTerm(t)).slice(0,4);
 const term=String(specific[0]||category||"service").trim();
 const termGroup=specific.length>1?`("${specific.map(t=>String(t).replace(/"/g,"")).join('" OR "')}")`:`"${term}"`;
 const buyerPhrases='("looking for" OR "need" OR "want to buy" OR "want to hire" OR "recommend" OR "suggest")';
 return clean([
  `${a} ${buyerPhrases} ${termGroup}`,
  `${a} ("anyone recommend" OR "can anyone suggest" OR "where can I find") ${termGroup}`,
  `${a} ("price" OR "cost" OR "budget" OR "quotation" OR "estimate") ${termGroup}`,
  `${a} ("chahiye" OR "mujhe chahiye" OR "खरीदना है" OR "मुझे चाहिए" OR "कहाँ मिलेगा") ${termGroup}`,
  `${a} ("looking to purchase" OR "want to buy" OR "planning to hire") ${termGroup}`,
  `${a} ("quote" OR "quotation" OR "estimate" OR "service required") ${termGroup}`
 ]);
}
export function buildBlueskyPostQueries(category, area, terms = [], services = []) {
 const targets = String(area || "India").split(/[;|]/).map(value => normalizeSearchArea(value)).filter(Boolean);
 const context = [category, ...(terms || []), ...(services || [])].map(value => String(value || "").toLowerCase()).join(" ");
 if(/digital marketing|social media|seo|google ads|ppc|lead generation|branding|advertis|marketing agency/.test(context)) return [];
 const constructionDemand = /construct|builder|contractor|civil|house|home building|renovat/.test(context);
 // Prefer the consumer's actual need over generic profile labels such as "construction services".
 const subject = isPropertySalesCategory(category) ? "flat" : constructionDemand ? "house construction" : (cleanBusinessTerms([...(terms || []), ...(services || []), category])[0] || "local service");
 let intents = [
  "looking to buy " + subject,
  "need " + subject + " for personal use",
  "can anyone recommend a local shop for " + subject,
  "what is the price of " + subject
 ];
 const propertySalesIntent = isResidentialPropertySalesIntent(category,terms,services);
 if (propertySalesIntent) {
  // Search only explicit household purchase/viewing requirements; price-only and
  // generic "flat price" phrases mostly return broker inventory and promotions.
  intents = [
   "looking to buy a flat",
   "looking for a flat",
   "want to buy an apartment",
   "need a flat for my family",
   "looking for a 2BHK flat within my budget",
   "looking for a 3BHK apartment for my family",
   "request a property viewing because I want to buy",
   "flat kharedi karaycha aahe",
   "ghar ghaycha aahe",
   "2BHK flat pahije",
   "flat baghaycha aahe",
   "मुझे फ्लैट खरीदना है",
   "मुझे 2BHK चाहिए",
   "घर खरीदना है"
  ];
 } else if (/construct|builder|contractor|civil|house|home building|renovat/.test(context)) {
  intents = [
   "looking for a home builder for my house",
   "need a contractor for house construction",
   "request a home construction quote",
   "looking for a home renovation contractor"
  ];
 } else if (/digital marketing|social media|seo|google ads|ppc|lead generation|branding|advertis|marketing agency/.test(context)) {
  intents = [
   "looking for a digital marketing agency for my business",
   "need an SEO expert for my business",
   "can anyone recommend a social media marketing agency",
   "need Google Ads management for my business"
  ];
 } else if (/shoe|footwear|sneaker|sandals|slipper/.test(context)) {
  intents = [
   "looking to buy running shoes",
   "need sports shoes within my budget",
   "can anyone recommend a footwear shop",
   "looking for a shoe store to buy from"
  ];
 } else if (/manufactur|wholesale|supplier|vendor|distributor|industrial|raw material|bulk|b2b/.test(context)) {
  // B2B procurement categories must never generate supplier/manufacturer/wholesale searches.
  intents = [
   "looking to buy " + subject + " as an individual customer",
   "need " + subject + " for personal use",
   "what is the retail price of " + subject,
   "recommend a local shop selling " + subject
  ];
 } else if (/mobile|smartphone|phone|laptop|computer|electronics|gadget/.test(context)) {
  intents = ["looking to buy a smartphone","need a laptop within my budget","recommend an electronics shop","request an electronics price quote"];
 } else if (/water purifier|ro purifier|water filter|water treatment/.test(context)) {
  intents = ["need RO water purifier installation", "looking for water purifier repair", "need water filter service", "request water purifier AMC quotation"];
 } else if (/cctv|surveillance|security camera|video camera/.test(context)) {
  intents = ["need CCTV camera installation", "looking for CCTV repair service", "request security camera installation quote", "need a home surveillance system"];
 } else if (/broadband|internet service|wifi|wi-fi|fiber internet/.test(context)) {
  intents = ["need a new broadband connection", "looking for fiber internet provider", "request home WiFi installation", "need internet connection in my area"];
 } else if (/interior design|interior designer|modular kitchen|home decor/.test(context)) {
  intents = ["looking for a home interior designer", "need modular kitchen quotation", "request home renovation estimate", "need wardrobe and living room design"];
 } else if (/appliance repair|refrigerator|fridge|washing machine|air conditioner|ac repair/.test(context)) {
  intents = ["need refrigerator repair technician", "looking for washing machine repair", "need AC repair service at home", "request home appliance repair"];
 } else if (/furniture|sofa|bed|wardrobe/.test(context)) {
  intents = ["looking to buy a sofa","need home furniture","recommend a furniture shop","request a furniture quotation"];
 } else if (/plumb|electrician|electrical|wiring|home service/.test(context)) {
  intents = ["need a plumber at home","looking for an electrician","request a home repair quote","recommend a reliable home service"];
 } else if (/tuition|coaching|classes|education|training|course|tutor/.test(context)) {
  intents = ["looking for tuition classes","need a home tutor","recommend a coaching class","looking for a training institute"];
 } else if (/salon|beauty|spa|parlour|parlor/.test(context)) {
  intents = ["looking for a beauty salon","need a hair stylist","recommend a nearby salon","looking to book a beauty service"];
 } else if (/cater|food|restaurant|bakery|cake/.test(context)) {
  intents = ["looking for a caterer","need a bakery for a custom cake","recommend a restaurant","request a catering quote"];
 } else if (/car repair|automobile|garage|vehicle service|bike repair/.test(context)) {
  intents = ["need a car mechanic","looking for bike repair","recommend a vehicle service centre","request a car repair quote"];
 } else if (/solar|solar panel|inverter/.test(context)) {
  intents = ["looking for rooftop solar installation","need a solar panel installer","request a solar installation quote","recommend a solar company"];
 } else if (/jewell|gold|diamond|silver/.test(context)) {
  intents = ["looking to buy gold jewellery","need a jeweller recommendation","looking for a diamond ring","request a jewellery price quote"];
 }
 // Add price/budget-led buyer searches across categories without assuming one fixed price point.
 const budgetLanes=[
  "looking to buy "+subject+" within my budget",
  "need "+subject+" for my home within my budget",
  "looking for an affordable "+subject+" for personal use",
  "want to purchase "+subject+" under my budget",
  "need a quote for "+subject+" for my home",
  "looking to buy "+subject+" under ₹5000"
 ];
 // Shorter Bluesky searches improve recall; the strict classifier still decides whether a post is a real buyer request.
 const recallLanes=[
  "need "+subject,
  "looking for "+subject,
  "want to buy "+subject,
  "looking to buy "+subject,
  "request "+subject+" quote",
  "need "+subject+" under 1000",
  "looking for "+subject+" in my area",
  "mujhe "+subject+" chahiye",
  "need "+subject+" chahiye",
  subject+" kharidna hai",
  subject+" pahije",
  "मुझे "+subject+" चाहिए",
  "मला "+subject+" पाहिजे"
 ];
 if(/construct|builder|contractor|civil|house|home building|renovat/.test(context)){
  recallLanes.push("need contractor","contractor chahiye","ghar banwana","घर बनवाना है","बिल्डर चाहिए");
 }
 intents = propertySalesIntent
  ? [...intents]
  : [...recallLanes, ...intents, ...budgetLanes, ...regionalBuyerIntents(subject)];
 const queries = [];
 for (const target of targets) {
  for (const intent of intents) {
   const normalizedIntent = intent.toLowerCase();
   const alreadyContainsSubject = subject.length >= 3 && normalizedIntent.includes(subject.toLowerCase());
   const query = (target + " " + intent + (alreadyContainsSubject ? "" : " " + subject)).replace(/\s+/g, " ").trim();
   if (query.length <= 180 && !/[()]/.test(query) && !/\bOR\b/i.test(query) && !/\bsite:/i.test(query)) queries.push(query);
  }
 }
 return [...new Set(queries)];
}
/**
 * Recall fallback for Bluesky remains scoped to the business's configured service area.
 * An unscoped query cannot supply locality evidence and only adds unrelated public posts.
 */
export function buildBroadBlueskyPostQueries(category, terms = [], services = [], seed = 0, limit = 3, area = "India") {
 const generated = buildBlueskyPostQueries(category, area, terms, services);
 const queries = [...new Set(generated
  .map(query => String(query || "").trim())
  .filter(query => query.length > 0 && query.length <= 180))];
 if (!queries.length) return [];
 const start = Math.abs(Math.floor(Number(seed) || 0)) % queries.length;
 const rotated = [...queries.slice(start), ...queries.slice(0, start)];
 return rotated.slice(0, Math.max(1, Math.min(Number(limit) || 3, queries.length)));
}

export function buildPublicPostQueries(category,area,terms=[],services=[]){
 const targets=String(area||"India").split(/[;|]/).map(value=>value.trim()).filter(Boolean);
 const queries=targets.flatMap(target=>buildPublicPostQueriesForArea(category,normalizeSearchArea(target),terms,services));
 return [...new Set(queries)].slice(0,Math.max(6,targets.length*6));
}
export function rotateLocationCoverageQueries(queries,area,seed=0,limit=6){
 const targets=String(area||"India").split(/[;|]/).map(value=>normalizeSearchArea(value)).filter(Boolean);
 const list=Array.isArray(queries)?queries:[];
 if(!targets.length)return rotateDiscoveryQueries(list,seed,limit);
 const groups=targets.map(target=>list.filter(query=>String(query||"").toLowerCase().replace(/^["\']|["\'](?=\s)/g, "").startsWith(target.toLowerCase()+" ")));
 const start=Math.abs(Number(seed)||0)%Math.max(1,groups.length);
 const selected=[];
 for(let i=0;i<groups.length;i++){
  const group=groups[(start+i)%groups.length];
  if(group.length)selected.push(group[(start+i)%group.length]);
 }
 const max=Math.max(Number(limit)||6,selected.length);
 const remaining=rotateDiscoveryQueries(list,seed,max).filter(query=>!selected.includes(query));
 return [...selected,...remaining].slice(0,max);
}
export function queryCoversTargetArea(query,area){
 const text=" "+String(query||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim()+" ";
 const indiaStates=new Set(["andhra pradesh","arunachal pradesh","assam","bihar","chhattisgarh","goa","gujarat","haryana","himachal pradesh","jharkhand","karnataka","kerala","madhya pradesh","maharashtra","manipur","meghalaya","mizoram","nagaland","odisha","punjab","rajasthan","sikkim","tamil nadu","telangana","tripura","uttar pradesh","uttarakhand","west bengal","delhi","jammu and kashmir","ladakh","puducherry","india","bharat"]);
 const targets=String(area||"").split(/[;|]/).map(value=>{
  const parts=value.split(",").map(part=>part.trim()).filter(part=>!indiaStates.has(part.toLowerCase()));
  return parts.slice(0,2).join(" ").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
 }).filter(Boolean);
 return targets.some(target=>target.split(/\s+/).filter(Boolean).every(token=>text.includes(" "+token+" ")));
}

export function chooseBusinessCategory(niche, businessType, services = [], description = "") {
 const candidates=[niche,businessType,...services].map(v=>String(v||"").trim()).filter(Boolean);
 if(isPropertySalesBusiness(niche,businessType,services,description))return "real estate";
 return candidates.find(v=>/construct|renovat|building|builder|contractor|civil/i.test(v))||candidates.find(v=>!isGenericBusinessTerm(v))||candidates[0]||"local business";
}
function budgetIntent(category,terms,profile={}) {
 const text=[category,...terms,profile.description||"",profile.audience||""].join(" ").toLowerCase();
 const rangeList=Array.isArray(profile.priceRanges)?profile.priceRanges:String(profile.priceRanges||profile.price_range||"").split(/[;,]/);const supplied=[...rangeList,profile.price||profile.budget||""].map(v=>String(v||"").trim()).filter(Boolean);
 if(supplied.length) return supplied.slice(0,5).map(v=>`"budget ${v}" OR "under ${v}" OR "price ${v}"`).join(" OR ");
 if(/construction|builder|contractor|renovat|real estate|flat|house|property/.test(text))
  return '"5 lakh" OR "10 lakh" OR "20 lakh" OR "50 lakh" OR "per sq ft" OR "construction budget" OR "estimate"';
 if(/shoe|footwear|sneaker|sandals|slipper/.test(text))
  return '"under ₹500" OR "under ₹1000" OR "under ₹2000" OR "under ₹5000" OR "budget 500" OR "budget 1000" OR "budget 2000" OR "budget 5000"';
 if(/mobile|phone|laptop|computer|electronics|electronic/.test(text))
  return '"under ₹5000" OR "under ₹10000" OR "under ₹25000" OR "under ₹50000" OR "budget 10000" OR "budget 25000"';
 if(/jewell|gold|diamond/.test(text))
  return '"budget" OR "under ₹5000" OR "under ₹10000" OR "under ₹25000" OR "price range"';
 return '"budget" OR "under ₹500" OR "under ₹1000" OR "under ₹5000" OR "under ₹10000" OR "price range"';
}
export function buildDiscoveryQueries(category,area,terms=[],profile={}) {
 const discoveryContext=[category,...(terms||[])].map(value=>String(value||"").toLowerCase()).join(" ");
 if(/digital marketing|social media management|social media marketing|seo|google ads|ppc|lead generation|branding|advertis|marketing agency/.test(discoveryContext)) return [];
 const generic=isGenericBusinessTerm(category),safeCategory=generic?"local business":String(category||"local business").trim(),safeArea=String(area||"India").trim(),main=isResidentialPropertySalesIntent(safeCategory,terms,profile.services||[])?["flat","apartment","residential property","2BHK","3BHK"]:cleanBusinessTerms(terms).slice(0,6);
 if(generic&&!main.length)return [`"${safeArea}" local business ("looking for" OR "need" OR "recommend" OR "request a quote") -news -article -press release`];
 const phrases=main.length?main.map(t=>`"${t}"`).join(" OR "):`"${safeCategory}"`,base=`"${safeArea}" (${phrases})`,sites=["site:quora.com","site:linkedin.com/posts","site:x.com","site:bsky.app/profile"],exclude=" -news -article -press release -market report -tender -government -directory -catalog -review -guide";
 const indiaStates=new Set(["andhra pradesh","arunachal pradesh","assam","bihar","chhattisgarh","goa","gujarat","haryana","himachal pradesh","jharkhand","karnataka","kerala","madhya pradesh","maharashtra","manipur","meghalaya","mizoram","nagaland","odisha","punjab","rajasthan","sikkim","tamil nadu","telangana","tripura","uttar pradesh","uttarakhand","west bengal","delhi","jammu and kashmir","ladakh","puducherry","india"]);
 const areaParts=String(area||"India").split(",").map(part=>part.trim()).filter(Boolean);
 const searchAreas=areaParts.slice(0,2).filter(part=>!indiaStates.has(part.toLowerCase()));
 const searchAreaClause=searchAreas.length?(`(${searchAreas.map(part=>`"${part.replace(/"/g,"")}"`).join(" OR ")})`):`"${safeArea}"`;
 const publicPostBase=`${searchAreaClause} (${phrases})`;
 const budgets=budgetIntent(safeCategory,main,profile);
 const lanes=[
 `${base} ("looking for" OR "need" OR "seeking" OR "request a quote")`,

 `${base} (buy OR purchase OR "want to buy" OR "where can I buy" OR "where to buy")`,
 `${base} ("anyone recommend" OR "recommend a" OR "suggest a" OR "trusted" OR "reliable")`,
 `${base} ("looking to buy" OR "want to purchase" OR "need for my home") ("price" OR "cost" OR "quotation" OR "quote" OR "estimate")`,
 `${base} ("looking to buy" OR "want to purchase" OR "need for personal use") (${budgets})`,
 `${base} ("chahiye" OR "mujhe chahiye" OR "kharidna hai" OR "buy karna" OR "mangwana hai")`,
 `${base} ("मुझे चाहिए" OR "खरीदना है" OR "कहाँ मिलेगा" OR "कहां मिलेगा" OR "कीमत" OR "बजट")`,
 `${base} ("need a" OR "need an" OR "need some" OR "need someone")`,
 `${base} ("looking to purchase" OR "planning to buy" OR "ready to buy" OR "want to purchase")`,
 `${base} ("request a quote" OR "get quotation" OR "estimate needed" OR "quotation required")`,
 `${base} ("urgent" OR "today" OR "this week" OR "asap") ("need" OR "looking for" OR "hire" OR "buy")`,
 `${base} ("for personal use" OR "for my home" OR "for myself" OR "individual purchase") ("need" OR "buy" OR "price")`,
 `${base} ("available near me" OR "shop near me" OR "store near me" OR "service in")`,
 `${base} ("which shop" OR "which seller" OR "which brand" OR "best place to buy")`,
 `${base} ("recommendation needed" OR "suggestions needed" OR "please suggest")`,
 `${sites[0]} ${publicPostBase} ("looking for" OR "need" OR "recommend" OR "quote")`,
 `${sites[1]} ${publicPostBase} ("need" OR "price" OR "recommend" OR "buy" OR "quotation")`,
 `${sites[2]} ${publicPostBase} ("looking for" OR "need" OR "quotation" OR "recommend")`,
 `${sites[3]} ${publicPostBase} ("looking for" OR "need" OR "request" OR "buy")`,
 `${base} ("budget" OR "within my budget" OR "price range" OR "affordable")`,
 `${base} ("customer requirement" OR "buyer requirement" OR "looking to hire")`,
 `${base} ("कितने का" OR "कीमत" OR "दाम" OR "बजट" OR "चाहिए")`,
 `${base} ("booking" OR "appointment" OR "availability" OR "schedule")`
 ];
 const propertySalesIntent=isResidentialPropertySalesIntent(safeCategory,terms,profile.services||[]);
 if(propertySalesIntent){
  // Property discovery must express an actual household purchase requirement.
  // Avoid price-only, recommendation-only and seller inventory queries that
  // repeatedly surface broker promotions, auction notices and listings.
  lanes.splice(0,lanes.length,
   `"${safeArea}" ("I am looking to buy" OR "looking to buy") (flat OR apartment OR 2BHK OR 3BHK)`,
   `"${safeArea}" ("want to purchase" OR "planning to buy") (flat OR apartment OR house)`,
   `"${safeArea}" ("need a flat" OR "need an apartment") ("for my family" OR "for my home")`,
   `"${safeArea}" ("looking for a 2BHK" OR "looking for a 3BHK") ("my budget" OR "within my budget")`,
   `"${safeArea}" ("buyer requirement" OR "home buyer") ("looking to buy" OR "need a flat")`,
   `"${safeArea}" ("resale flat" OR "ready to move apartment") ("looking to buy" OR "want to purchase")`,
   `"${safeArea}" ("property viewing" OR "site visit") ("I am looking" OR "looking to buy" OR "need a flat")`,
   `"${safeArea}" ("घर खरीदना है" OR "मुझे फ्लैट खरीदना है" OR "मुझे 2BHK चाहिए")`,
   `"${safeArea}" ("flat kharedi karaycha aahe" OR "ghar ghaycha aahe" OR "2BHK flat pahije")`,
   `"${safeArea}" ("buying a home for my family" OR "need a family home") (flat OR apartment OR house)`,
   `"${safeArea}" ("budget is" OR "budget around") (flat OR apartment OR 2BHK) ("looking to buy" OR "need")`,
   `"${safeArea}" ("want to buy my first home" OR "looking to purchase a home")`
  );
 }
 if(!propertySalesIntent && /construction|builder|contractor|house|home building|renovat/i.test(safeCategory+" "+main.join(" "))){
  const bookingLane=lanes.find(q=>q.includes('"booking"'));
  lanes.splice(20);
  if(bookingLane&&!lanes.includes(bookingLane))lanes.push(bookingLane);
  lanes.unshift(
   `"${safeArea}" ("looking for a builder" OR "need a contractor" OR "recommend a home builder") "house construction"`,
   `"${safeArea}" ("house construction quote" OR "construction quotation" OR "per sq ft rate") "my house"`,
   `"${safeArea}" ("ghar banwana hai" OR "ghar banane ke liye" OR "घर बनवाना है" OR "मकान बनवाना है") (contractor OR builder)`,
   `"${safeArea}" ("planning to build my house" OR "want to construct my home" OR "need home construction" OR "planning a renovation" OR "want to renovate my home")`
  );
 }
 const constructionCategory=!propertySalesIntent && /construction|builder|contractor|house|home building|renovat/i.test(safeCategory+" "+main.join(" "));
 return [...new Set(lanes.map(q=>(q+exclude+" -subcontractor -supplier -vendor -labour -tender").replace(/\\s+/g," ").trim()))].slice(0,25);
}
/**
 * Build source-specific search-engine queries for public customer-authored posts.
 * Each configured target area receives a lane on every approved public-post domain.
 * URL policy, freshness and buyer-intent checks still gate prospect qualification.
 */
function regionalBuyerIntents(subject) {
 const value=String(subject||"local service").trim().slice(0,48);
 return [
  "मुझे "+value+" चाहिए",
  "मुझे "+value+" अपने घर के लिए चाहिए",
  "मुझे "+value+" खरीदना है",
  "मला "+value+" पाहिजे",
  "मला "+value+" घ्यायचे आहे",
  "mujhe "+value+" chahiye",
  "mujhe "+value+" personal use ke liye chahiye",
  "mujhe "+value+" kharidna hai",
  "mala "+value+" pahije",
  "mala "+value+" ghayche aahe"
 ];
}

export function buildTargetedPublicPostQueries(category, area, terms = [], services = []) {
 const targets=String(area||"India").split(/[;|]/).map(value=>normalizeSearchArea(value)).filter(Boolean);
 const text=[category,...(terms||[]),...(services||[])].map(v=>String(v||"").toLowerCase()).join(" ");
 if(/digital marketing|social media|seo|google ads|ppc|lead generation|branding|advertis|marketing agency|manufactur|wholesale|supplier|vendor|distributor|industrial|raw material|bulk|b2b/.test(text)) return [];
 const specific=[...new Set([...(terms||[]),...(services||[]),category].map(v=>String(v||"").trim()).filter(v=>v.length>=3&&!isGenericBusinessTerm(v)))];
 const propertySalesIntent=isResidentialPropertySalesIntent(category,terms,services);
 const constructionIntent=!propertySalesIntent && /construct|builder|contractor|civil|house|home building|renovat/i.test(text);
 const preferredSubject=propertySalesIntent?"flat":(specific.find(value=>/construct|builder|contractor|civil|house|home building|renovat/i.test(value))||specific[0]||category);
 // Avoid repeating generic profile labels such as "construction services" in buyer queries.
 // The category-specific intent phrases below carry the actual consumer need.
 const categoryTerm=constructionIntent?"house construction":String(preferredSubject||"local service").replace(/"/g,"").trim();
 let intents=["looking for","need","request a quote","where can I find"];
 if(propertySalesIntent)intents=["looking to buy a flat","looking for a flat","need a flat in my area","looking for a 2BHK flat","want to buy an apartment","looking for an apartment","need a 2BHK apartment within my budget","looking for property in my budget","request a property viewing","flat kharedi karaycha aahe","ghar ghaycha aahe","2BHK flat pahije","flat baghaycha aahe","मुझे फ्लैट खरीदना है","मुझे 2BHK चाहिए","घर खरीदना है"];
 if(/digital marketing|social media|seo|google ads|ppc|lead generation|branding|advertis|marketing agency/.test(text))
  intents=["need digital marketing","need SEO services","looking for marketing agency","need social media manager"];
 else if(!propertySalesIntent && /construct|builder|contractor|civil|house|home building|renovat/.test(text))
  intents=["need a builder","need a contractor","house construction quote","need home renovation","looking to build my own house","looking for a contractor to build my house","ghar banwana hai","ghar banane ke liye contractor chahiye","मुझे घर बनवाना है","मकान बनवाना है","मला घर बांधायचे आहे","घर बांधायचं आहे","बांधकामासाठी कंत्राटदार हवा","घराच्या बांधकामासाठी कॉन्ट्रॅक्टर हवा"];
 else if(/shoe|footwear|sneaker|sandals|slipper/.test(text))
  intents=["looking to buy shoes","need sports shoes","where can I buy footwear","shoe shop recommendation"];
 else if(/mobile|smartphone|phone|laptop|computer|electronics|gadget/.test(text))
  intents=["looking to buy a smartphone","need a laptop within my budget","recommend an electronics shop","request an electronics price quote"];
 else if(/furniture|sofa|bed|wardrobe/.test(text))
  intents=["looking to buy a sofa","need home furniture","recommend a furniture shop","request a furniture quotation"];
 else if(/plumb|electrician|electrical|wiring|home service/.test(text))
  intents=["need a plumber at home","looking for an electrician","request a home repair quote","recommend a reliable home service"];
 else if(/tuition|coaching|classes|education|training|course|tutor/.test(text))
  intents=["looking for tuition classes","need a home tutor","recommend a coaching class","looking for a training institute"];
 else if(/salon|beauty|spa|parlour|parlor/.test(text))
  intents=["looking for a beauty salon","need a hair stylist","recommend a nearby salon","looking to book a beauty service"];
 else if(/cater|food|restaurant|bakery|cake/.test(text))
  intents=["looking for a caterer","need a bakery for a custom cake","recommend a restaurant","request a catering quote"];
 else if(/car repair|automobile|garage|vehicle service|bike repair/.test(text))
  intents=["need a car mechanic","looking for bike repair","recommend a vehicle service centre","request a car repair quote"];
 else if(/water purifier|ro purifier|water filter|water treatment/.test(text))
  intents=["need RO water purifier installation","looking for water purifier repair","need water filter service","request water purifier AMC quotation"];
 else if(/cctv|surveillance|security camera|video camera/.test(text))
  intents=["need CCTV camera installation","looking for CCTV repair service","request security camera installation quote","need a home surveillance system"];
 else if(/broadband|internet service|wifi|wi-fi|fiber internet/.test(text))
  intents=["need a new broadband connection","looking for fiber internet provider","request home WiFi installation","need internet connection in my area"];
 else if(/interior design|interior designer|modular kitchen|home decor/.test(text))
  intents=["looking for a home interior designer","need modular kitchen quotation","request home renovation estimate","need wardrobe and living room design"];
 else if(/appliance repair|refrigerator|fridge|washing machine|air conditioner|ac repair/.test(text))
  intents=["need refrigerator repair technician","looking for washing machine repair","need AC repair service at home","request home appliance repair"];
 else if(/solar|solar panel|inverter/.test(text))
  intents=["looking for rooftop solar installation","need a solar panel installer","request a solar installation quote","recommend a solar company"];
 else if(/jewell|gold|diamond|silver/.test(text))
  intents=["looking to buy gold jewellery","need a jeweller recommendation","looking for a diamond ring","request a jewellery price quote"];
 else if(/doctor|clinic|dentist|dental|hospital|diagnostic|physiotherap|healthcare|medical/.test(text))
  intents=["looking for a doctor","need a dentist appointment","recommend a nearby clinic","looking for diagnostic tests","need a physiotherapist"];
 else if(/cleaning|housekeeping|pest control|sanitiz|deep clean/.test(text))
  intents=["need home cleaning service","looking for pest control","request a deep cleaning quote","recommend a reliable cleaning company"];
 else if(/packers|movers|relocation|office shifting|搬家/.test(text))
  intents=["need packers and movers","looking for home relocation service","request a moving quote","need office shifting service"];
 else if(!propertySalesIntent && /real estate|property|flat|apartment|rental|rent|buy a house/.test(text))
  intents=["looking to buy a flat","need a rental apartment","looking for property in my budget","request a property viewing"];
 else if(/lawyer|legal|chartered accountant|accountant|tax consultant|consultant|professional service/.test(text))
  intents=["looking for a lawyer","need a chartered accountant","looking for a tax consultant","request a professional service consultation"];
 else if(/event|wedding|photograph|cameraman|decorator|party planner/.test(text))
  intents=["looking for a wedding photographer","need an event decorator","request an event planning quote","looking for a caterer for an event"];
 // Construction already has explicit English, Hindi and Marathi household-buyer phrases.
 // Generic "mujhe <category> ka price chahiye" variants were producing irrelevant social posts.
 if(!constructionIntent&&!propertySalesIntent){
  intents=[...intents,"looking to buy "+categoryTerm+" under ₹1000","need "+categoryTerm+" within my budget"];
 }
 if(!constructionIntent)intents=[...intents,...regionalBuyerIntents(categoryTerm)];
 const exclusions="-jobs -careers -vacancies -recruitment -testimonial -completed -portfolio -project-update -inauguration";
 const queries=[];
 const hosts=["site:linkedin.com/posts","site:x.com","site:quora.com","site:bsky.app/profile"];
 for(const target of targets){
  const location='"'+target.replace(/"/g,"")+'"';
  for(const intent of intents){
   for(const host of hosts){
    const subjectClause=intent.toLowerCase().includes(categoryTerm.toLowerCase())?"":" "+categoryTerm;
    const query=location+' '+intent+subjectClause+' '+host+' '+exclusions;
    if(query.length<=220)queries.push(query);
   }
  }
 }
 // Recommendation-only queries disproportionately retrieve seller promotions and research guides.
 // Keep the direct buyer, price, quote, and personal-need lanes; those remain gated by qualification.
 return [...new Set(queries)].filter(query=>! /\b(recommend|recommendation|suggest|suggestions)\b/i.test(query));
}
export function rotateDiscoveryQueries(queries,seed=0,limit=6){const list=[...queries];if(!list.length)return[];const start=Math.abs(Number(seed)||0)%list.length;const rotated=[...list.slice(start),...list.slice(0,start)];return rotated.slice(0,Math.max(1,Math.min(Number(limit)||6,list.length)));}
/**
 * Keep one query lane per approved public-post host on each run.
 * Rotating the intent within each host prevents a run from spending all
 * its search requests on one platform while other approved sources go untouched.
 */
const DIRECT_BUYER_QUERY_SIGNALS = [
 ["need",5],["looking for",4],["want to buy",6],["looking to buy",6],
 ["looking to purchase",6],["want to purchase",6],["request a quote",6],
 ["quotation",5],["quote",4],["price",4],["budget",3],
 ["urgent",3],["today",3],["this week",3],["asap",3],
 ["availability",3],["booking",3],["appointment",3],["installation",3],
 ["repair",3],["hire",4],
 ["bulk quotation",5],["service required",5],["quotation required",6],["anyone have",3],["where to get",4],["where can i get",4],["can someone do",4],["need someone",5],["require a",4],["need it installed",5],["looking for someone",5],["looking for a provider",5],["मुझे",3],["चाहिए",4],["खरीदना है",6],
 ["कीमत",4],["बजट",3],["मला",3],["पाहिजे",4],["कोटेशन",5],
 ["mujhe",3],["chahiye",4],["kharidna hai",6],["price chahiye",5],["quotation pahije",6]
];
const WEAK_OR_NOISY_QUERY_SIGNALS = [
 ["recommend",-2],["suggest",-2],["best place",-2],["which shop",-2],
 ["supplier",-7],["manufacturer",-7],["wholesaler",-7],["distributor",-7],["bulk quotation",-7],["purchase order",-8],["rfq",-8],["review",-4],["guide",-4],["market report",-8],["directory",-8],
 ["job",-8],["career",-8],["vacancy",-8],["testimonial",-5],
 ["portfolio",-5],["project update",-5],["inauguration",-5],["we offer",-7],["our services",-7],["our company",-6],["contact us",-5],["dm to order",-7],["available now",-4],["limited offer",-6],["special discount",-6],["promotional offer",-7],["call now",-5],["book now",-3],["we are a supplier",-7],["our latest project",-6],["now selling",-6],["promote our",-7]
];
export function scorePublicPostQueryIntent(query){
 if(typeof query!=="string")return 0;
 const value=query.toLowerCase();
 if(!value.trim())return 0;
 let score=0;
 let hasDirectBuyerSignal=false;
 const explicitBuyerSignals=["looking to buy","want to buy","looking to purchase","want to purchase","looking to hire","want to hire","looking to build","looking for a contractor","looking for a builder","looking for a home builder","request a quote","request a property viewing","quotation required","service required","need a","need an","need someone","need a contractor","need a builder","need a dentist appointment","need home cleaning","ghar banwana hai","मुझे","मला","चाहिए","पाहिजे","खरीदना है"];
 for(const signal of explicitBuyerSignals)if(value.includes(signal))hasDirectBuyerSignal=true;
 for(const [signal,weight] of DIRECT_BUYER_QUERY_SIGNALS)if(weight>0&&value.includes(signal))hasDirectBuyerSignal=true;
 for(const [signal,weight] of DIRECT_BUYER_QUERY_SIGNALS)if(value.includes(signal))score+=weight;
 for(const [signal,weight] of WEAK_OR_NOISY_QUERY_SIGNALS)if(value.includes(signal))score+=weight;
 // Recommendation, price-comparison and generic research lanes are useful for
 // Raw Searches, but should not outrank direct purchase/service requests.
 if(!hasDirectBuyerSignal)score-=10;
 return score;
}
export function selectBalancedPublicPostSearchQueries(queries,seed=0,hostsLimit=4){
 const list=Array.isArray(queries)?queries.filter(query=>typeof query==="string"&&query.trim()):[];
 const hosts=["linkedin.com/posts","x.com","quora.com","bsky.app/profile"];
 const normalizedSeed=Math.floor(Math.abs(Number(seed)||0));
 const limit=Math.max(0,Math.min(hosts.length,Math.floor(Number(hostsLimit)||0)));
 if(!list.length||!limit)return[];
 const locationPrefixes=[...new Set(list.map(query=>String(query||"").match(/^"([^"]+)"\s/)?.[1]).filter(Boolean))];
 const locationIndex=locationPrefixes.length?Math.floor(normalizedSeed/hosts.length)%locationPrefixes.length:0;
 const selectedLocation=locationPrefixes[locationIndex]||"";
 const selected=[];
 for(let offset=0;offset<hosts.length&&selected.length<limit;offset++){
  const host=hosts[(offset+normalizedSeed)%hosts.length];
  const hostMatches=list.filter(query=>String(query||"").toLowerCase().includes("site:"+host));
  const matches=selectedLocation?hostMatches.filter(query=>String(query||"").startsWith('"'+selectedLocation+'" ')):hostMatches;
  const pool=matches.length?matches:hostMatches;
  if(!pool.length)continue;
  const ranked=pool.map(query=>({query,score:scorePublicPostQueryIntent(query)}));
  const bestScore=Math.max(...ranked.map(item=>item.score));
  const best=ranked.filter(item=>item.score===bestScore).map(item=>item.query);
  selected.push(best[Math.floor(normalizedSeed/hosts.length)%best.length]);
 }
 return selected;
}
export function selectPublicPostSearchQueries(queries, seed=0, limit=2){
 const list=Array.isArray(queries)?queries:[];
 const sitePattern=/site:(?:quora\.com|linkedin\.com\/posts|x\.com|bsky\.app\/profile)/i;
 const targeted=list.filter(query=>sitePattern.test(String(query||"")));
 const source=targeted.length?targeted:list;
 if(!source.length)return[];
 const start=Math.abs(Number(seed)||0)%source.length;
 const rotated=[...source.slice(start),...source.slice(0,start)];
 const selected=rotated.slice(0,Math.max(1,Math.min(Number(limit)||2,source.length)));
 if(selected.length<limit){
  for(const query of list){if(selected.length>=limit)break;if(!selected.includes(query))selected.push(query);}
 }
 return selected;
}
