const GENERIC = new Set(["service","services","business","businesses","shop","shops","store","stores","company","companies","local","agency","agencies","pune","india","best","top","product","products","marketing","retail","retailer","retailers"]);
export const isGenericBusinessTerm = (value) => GENERIC.has(String(value || "").toLowerCase().trim());
export const cleanBusinessTerms = (terms = []) => [...new Set(terms.map((value) => String(value || "").trim().toLowerCase()).filter((term) => term.length >= 3 && !isGenericBusinessTerm(term)))];
export function expandBuyerTerms(category,terms=[],services=[]){
 const text=[category,...terms,...services].map(v=>String(v||"").toLowerCase()).join(" ");
 const extras=[];
 if(/digital marketing|social media|seo|google ads|ppc|lead generation|branding|advertis|marketing agency/.test(text))
  extras.push("digital marketing","marketing agency","SEO","search engine optimization","social media marketing","social media manager","Google Ads","PPC","lead generation","branding","online marketing");
 if(/construct|builder|contractor|civil|house|home building|renovat|flat development/.test(text))
  extras.push("builder","contractor","civil contractor","house construction","home construction","home builder","renovation","ghar banwana","ghar banane ke liye","मकान बनवाना","घर बनवाना");
 return cleanBusinessTerms([...(terms||[]),...(services||[]),...extras]);
}
export function buildPublicPostQueries(category,area,terms=[],services=[]){
 const text=[category,...(terms||[]),...(services||[])].map(v=>String(v||"").toLowerCase()).join(" ");
 const a=String(area||"India").trim();
 if(/construct|builder|contractor|civil|house|home building|renovat|flat development/.test(text))
  return [a+" need a contractor",a+" looking for a builder",a+" ghar banwana hai"];
 if(/digital marketing|social media|seo|google ads|ppc|lead generation|branding|advertis|marketing agency/.test(text))
  return [a+" need digital marketing",a+" looking for SEO help",a+" anyone recommend social media marketing"];
 return [a+" need "+category,a+" looking for "+category,a+" anyone recommend "+category];
}
export function chooseBusinessCategory(niche, businessType, services = []) {
 const candidates=[niche,businessType,...services].map(v=>String(v||"").trim()).filter(Boolean);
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
 const generic=isGenericBusinessTerm(category),safeCategory=generic?"local business":String(category||"local business").trim(),safeArea=String(area||"India").trim(),main=cleanBusinessTerms(terms).slice(0,6);
 if(generic&&!main.length)return [`"${safeArea}" local business ("looking for" OR "need" OR "recommend" OR "request a quote") -news -article -press release`];
 const product=main[0]||safeCategory,phrases=main.length?main.map(t=>`"${t}"`).join(" OR "):`"${safeCategory}"`,base=`"${safeArea}" (${phrases})`,sites=["site:reddit.com","site:quora.com","site:facebook.com/groups","site:linkedin.com/posts"],exclude=" -news -article -press release -market report -tender -government -directory -catalog -review -guide";
 const budgets=budgetIntent(safeCategory,main,profile);
 const lanes=[
 `${base} ("looking for" OR "need" OR "seeking" OR "request a quote") (${product})`,
 `${base} (buy OR purchase OR "want to buy" OR "where can I buy" OR "where to buy") (${product})`,
 `${base} ("anyone recommend" OR "recommend a" OR "suggest a" OR "trusted" OR "reliable") (${product})`,
 `${base} ("price for" OR "price of" OR "cost" OR "quotation" OR "quote" OR "estimate") (${product})`,
 `${base} (${budgets}) (${product})`,
 `${base} ("chahiye" OR "mujhe chahiye" OR "kharidna hai" OR "buy karna" OR "mangwana hai") (${product})`,
 `${base} ("मुझे चाहिए" OR "खरीदना है" OR "कहाँ मिलेगा" OR "कहां मिलेगा" OR "कीमत" OR "बजट") (${product})`,
 `${base} ("need a" OR "need an" OR "need some" OR "need someone") (${product})`,
 `${base} ("looking to purchase" OR "planning to buy" OR "ready to buy" OR "want to purchase") (${product})`,
 `${base} ("request a quote" OR "get quotation" OR "estimate needed" OR "quotation required") (${product})`,
 `${base} ("urgent" OR "today" OR "this week" OR "asap") ("need" OR "looking for" OR "hire" OR "buy") (${product})`,
 `${base} ("bulk" OR "wholesale" OR "quantity" OR "multiple" OR "for project") ("need" OR "quote" OR "supplier") (${product})`,
 `${base} ("available near me" OR "shop near me" OR "supplier near me" OR "service in") (${product})`,
 `${base} ("which shop" OR "which seller" OR "which brand" OR "best place to buy") (${product})`,
 `${base} ("recommendation needed" OR "suggestions needed" OR "please suggest") (${product})`,
 `${sites[0]} ${base} ("looking for" OR "need" OR "recommend" OR "quote")`,
 `${sites[1]} ${base} ("need" OR "price" OR "recommend" OR "buy" OR "quotation")`,
 `${sites[2]} ${base} ("looking for" OR "need" OR "quotation" OR "recommend")`,
 `${sites[3]} ${base} ("looking for" OR "need" OR "request" OR "buy")`,
 `${base} ("budget" OR "within my budget" OR "price range" OR "affordable") (${product})`,
 `${base} ("compare price" OR "price comparison" OR "best price" OR "cost estimate") (${product})`,
 `${base} ("customer requirement" OR "buyer requirement" OR "looking to hire") (${product})`,
 `${base} ("कितने का" OR "कीमत" OR "दाम" OR "बजट" OR "चाहिए") (${product})`,
 `${base} ("lead" OR "inquiry" OR "enquiry" OR "contact for") (${product})`,
 `${base} ("booking" OR "appointment" OR "availability" OR "schedule") (${product})`
 ];
 if(/construction|builder|contractor|house|home building|renovat/i.test(safeCategory+" "+main.join(" "))){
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
 return [...new Set(lanes.map(q=>(q+exclude+" -subcontractor -supplier -vendor -labour -tender").replace(/\s+/g," ").trim()))].slice(0,25);
}
export function rotateDiscoveryQueries(queries,seed=0,limit=6){const list=[...queries];if(!list.length)return[];const start=Math.abs(Number(seed)||0)%list.length;const rotated=[...list.slice(start),...list.slice(0,start)];return rotated.slice(0,Math.max(1,Math.min(Number(limit)||6,list.length)));}