const GENERIC = new Set(["service","services","business","businesses","shop","shops","store","stores","company","companies","local","agency","agencies","pune","india","best","top","product","products","marketing","retail","retailer","retailers",]);
export const isGenericBusinessTerm = (value) => GENERIC.has(String(value || "").toLowerCase().trim());
export const cleanBusinessTerms = (terms = []) => [...new Set(terms.map((value) => String(value || "").trim().toLowerCase()).filter((term) => term.length >= 3 && !isGenericBusinessTerm(term)))];
export function chooseBusinessCategory(niche, businessType, services = []) {
 const candidates=[niche,businessType,...services].map(v=>String(v||"").trim()).filter(Boolean);
 return candidates.find(v=>/construct|renovat|building|builder|contractor|civil/i.test(v))||candidates.find(v=>!isGenericBusinessTerm(v))||candidates[0]||"local business";
}
export function buildDiscoveryQueries(category,area,terms=[]) {
 const generic=isGenericBusinessTerm(category),safeCategory=generic?"local business":String(category||"local business").trim(),safeArea=String(area||"India").trim(),main=cleanBusinessTerms(terms).slice(0,4);
 if(generic&&!main.length)return [`"${safeArea}" local business ("looking for" OR "need" OR "recommend" OR "request a quote") -news -article`];
 const product=main[0]||safeCategory,phrases=main.length?main.map(t=>`"${t}"`).join(" OR "):`"${safeCategory}"`,base=`"${safeArea}" (${phrases})`,sites=["site:reddit.com","site:quora.com","site:facebook.com/groups","site:linkedin.com/posts"],exclude=" -news -article -press release -market report -tender -government";
 const lanes=[
 `${base} ("looking for" OR "need" OR "seeking" OR "request a quote") (${product})`,
 `${base} (buy OR purchase OR "want to buy" OR "where can I buy" OR "where to buy") (${product})`,
 `${base} ("anyone recommend" OR "recommend a" OR "suggest a" OR availability booking) (${product})`,
 `${base} ("price for" OR "price of" OR "cost" OR "quotation" OR "quote" OR budget compare) (${product})`,
 `${base} ("under ₹500" OR "under ₹1000" OR "under ₹5000" OR "under Rs 500" OR "under Rs 1000" OR "under Rs 5000" OR "budget" OR "within" OR urgent today) (${product})`,
 `${base} ("chahiye" OR "mujhe chahiye" OR "kharidna hai" OR vendor supplier) (${product})`,
 `${base} ("मुझे चाहिए" OR "खरीदना है" OR "कहाँ मिलेगा") (${product})`,
 `${base} ("need a" OR "need an" OR "need some") (${product})`,
 `${base} ("looking to purchase" OR "planning to buy" OR "buying" OR planning renovation) (${product})`,
 `${sites[0]} ${base} ("looking for" OR "need" OR "recommend")`,
 `${sites[1]} ${base} ("need" OR "price" OR "recommend" OR "buy")`,
 `${sites[2]} ${base} ("looking for" OR "need" OR "quotation")`,
 `${sites[3]} ${base} ("looking for" OR "need" OR "request")`,
 `${base} ("request a quote" OR "get quotation" OR "estimate needed") (${product})`,
 `${base} ("available near me" OR "shop near me" OR "supplier near me") (${product})`,
 `${base} ("today" OR "urgent" OR "this week") ("need" OR "buy" OR "book") (${product})`,
 `${base} ("budget ₹500" OR "budget ₹1000" OR "budget ₹5000" OR "budget Rs 500" OR "budget Rs 1000" OR "budget Rs 5000" OR "my budget") (${product})`,
 `${base} ("कितने का" OR "कीमत" OR "दाम" OR "बजट") (${product})`
 ];
 return [...new Set(lanes.map(q=>(q+exclude).replace(/\s+/g," ").trim()))].slice(0,18);
}
export function rotateDiscoveryQueries(queries,seed=0,limit=3){const list=[...queries];if(!list.length)return[];const start=Math.abs(Number(seed)||0)%list.length;const rotated=[...list.slice(start),...list.slice(0,start)];return rotated.slice(0,Math.max(1,Math.min(Number(limit)||3,list.length)));}