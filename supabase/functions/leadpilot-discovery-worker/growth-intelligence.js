const normalize = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9\s]/g," ").replace(/\s+/g," ").trim();
const themeOf = (candidate) => {
 const text=normalize(candidate.title+" "+candidate.description);
 if(/price|cost|quote|quotation|budget|affordable/.test(text)) return "pricing-and-quotes";
 if(/recommend|suggest|trusted|best|experience/.test(text)) return "recommendations";
 if(/book|booking|appointment|available|availability/.test(text)) return "booking-and-availability";
 if(/urgent|today|immediately|asap/.test(text)) return "urgent-demand";
 if(/supplier|vendor|dealer|wholesale/.test(text)) return "supplier-demand";
 if(/buy|purchase|looking for|need|want/.test(text)) return "purchase-intent";
 return "general-local-demand";
};
const scoreSignal = (c) => {
 const intent = c.intent === "explicit" ? 30 : c.intent === "question" ? 20 : 0;
 const match = (c.matchedTerms?.length || 0) ? 20 : 0;
 const area = c.areaMatch ? 15 : 0;
 const freshness = c.fresh ? 15 : 0;
 const evidence = Math.min(10,Math.round((String(c.title||"").length>35?4:2)+(String(c.description||"").length>80?4:2)));
 const source = /google news|bing news/i.test(String(c.domain||"")) ? 4 : 8;
 const score = Math.min(100,intent+match+area+freshness+evidence+source);
 return {score,components:{intent,category_match:match,area_match:area,freshness,evidence,source_reliability:source}};
};
export function buildOpportunityRadar(candidates=[], category="local business", area="India") {
 const eligible=(candidates||[]).filter(c=>c.intent==="explicit"||c.intent==="question");
 const groups=new Map();
 for(const c of eligible){const theme=themeOf(c);if(!groups.has(theme))groups.set(theme,[]);groups.get(theme).push(c);}
 return [...groups.entries()].map(([theme,items])=>{
   const scores=items.map(scoreSignal);const average=Math.round(scores.reduce((s,x)=>s+x.score,0)/Math.max(1,scores.length));
   const top=items.slice().sort((a,b)=>scoreSignal(b).score-scoreSignal(a).score)[0];
   return {theme,title:`${theme.replace(/-/g," ")} detected for ${category} in ${area}`,summary:`${items.length} public buyer-intent/recommendation signal(s) clustered in this theme. Treat as opportunity research, not verified enquiries.`,quality_score:average,signal_count:items.length,evidence_urls:[...new Set(items.map(x=>x.url).filter(Boolean))].slice(0,8),recommended_action:theme==="pricing-and-quotes"?"Prepare a transparent price/quote explainer and invite customers to request a personalized quote.":theme==="recommendations"?"Create a helpful comparison/checklist post and invite people to share their requirements.":theme==="booking-and-availability"?"Publish a booking/availability enquiry CTA and clearly confirm availability before promising.":theme==="urgent-demand"?"Create a rapid-response enquiry CTA; do not claim immediate availability unless confirmed.":theme==="supplier-demand"?"Prepare a supplier/dealer capability post and ask for specification and quantity.":"Create a clear product/service explainer with a location-specific enquiry CTA.",top_url:top?.url||null};
 }).sort((a,b)=>b.quality_score-a.quality_score).slice(0,4);
}
export function buildMarketingExperiment(category,area,opportunity) {
 const topic=String(opportunity?.theme||"local-demand").replace(/-/g," ");
 return {hypothesis:`A ${topic} message with a clear local relevance and low-friction enquiry CTA will attract more qualified responses for ${category} in ${area}; compare variants before selecting.`,channel:"Organic social",variants:[
 {name:"Problem-led",hook:`Need help with ${category} in ${area}?`,body:`Share what you need and your preferred budget or timeline. We can help you understand suitable options.`,cta:"Send your requirement"},
 {name:"Helpful-guide",hook:`Choosing ${category} in ${area}? Start with these 3 questions.`,body:"Consider requirements, budget and timing before deciding. Ask us for guidance tailored to your situation.",cta:"Ask for guidance"},
 {name:"Direct-intent",hook:`Looking for ${category} around ${area}?`,body:"Tell us what you are looking for so we can respond with relevant information. Details and availability will be confirmed.",cta:"Request information"}
 ]};
}
export function weeklyOpportunityFingerprint(businessId,theme,dateValue=new Date()){
 const date=new Date(dateValue);const day=(date.getUTCDay()+6)%7;date.setUTCDate(date.getUTCDate()-day+3);
 const first=new Date(Date.UTC(date.getUTCFullYear(),0,4));const week=Math.ceil(((date.getTime()-first.getTime())/86400000+1)/7);
 return String(businessId)+":"+String(theme)+":"+date.getUTCFullYear()+"-"+String(week).padStart(2,"0");
}

export function buildResearchTrendRadar(articles=[],category="local business",area="India"){
 const lanes=[
  {theme:"local-market-trends",re:/trend|growing|growth|demand|popular|market|consumer|customer/i,action:"Use the cited coverage as a discussion topic; publish a helpful local explainer and invite customers to share their needs."},
  {theme:"pricing-and-cost-context",re:/price|cost|budget|afford|rate|inflation/i,action:"Create a transparent price-factor guide. Avoid copying prices from articles; ask customers for requirements before quoting."},
  {theme:"product-and-service-innovation",re:/launch|new product|innovation|technology|upgrade|feature/i,action:"Create a comparison or educational post explaining what this development may mean for local customers."},
  {theme:"seasonal-and-calendar-opportunities",re:/season|festival|holiday|monsoon|summer|winter|year.end/i,action:"Prepare a timely, useful checklist or seasonal guide for the local audience without inventing stock or offers."},
  {theme:"projects-and-infrastructure",re:/project|construction|infrastructure|development|opening|expansion/i,action:"Explore whether the cited local development creates a relevant service need; share a factual explainer and invite enquiries."}
 ];
 const groups=new Map();
 for(const article of articles||[]){const text=String(article.title||"")+" "+String(article.description||"");for(const lane of lanes){if(lane.re.test(text)){if(!groups.has(lane.theme))groups.set(lane.theme,{lane,items:[]});groups.get(lane.theme).items.push(article);break;}}}
 return [...groups.values()].map(({lane,items})=>({theme:lane.theme,title:lane.theme.replace(/-/g," ")+" research for "+category+" in "+area,summary:items.length+" recent news/research article(s) suggest a topic to investigate. This is market research—not verified demand or enquiries.",quality_score:Math.min(55,25+items.length*5),signal_count:items.length,evidence_urls:[...new Set(items.map((x:any)=>x.url).filter(Boolean))].slice(0,8),recommended_action:lane.action,top_url:items[0]?.url||null})).sort((a,b)=>b.signal_count-a.signal_count).slice(0,3);
}
