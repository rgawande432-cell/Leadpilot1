(function(root){
 "use strict";
 const BUYER_INTENT=/(looking for|need a|need an|need someone|need some|want to buy|want to hire|where can i buy|anyone selling|recommend (a|an|some)|suggest (a|an|some)|requirement for|require (a|an)|looking to purchase|price for|quote for|quotation for|request (a |an )?(quote|quotation)|available in|available near|urgent requirement|koi.*chahiye|mujhe.{0,50}chahiye|ghar banwana hai|ghar banane ke liye contractor chahiye|मुझे.{0,50}(चाहिए|खरीदना है|करवाना है)|मला.{0,50}(पाहिजे|हवे|घ्यायचे आहे|करायचे आहे))/iu;
 const EXCLUDE=/(job vacancy|hiring|course|webinar|tutorial|how to become|digital marketing services|agency services|sell your|we offer|our services|press release|news article)/i;
 const STOP=new Set(["looking","need","want","business","services","service","shop","store","company","india","near","with","from","that","this","your","have","under","over","best","good","and","the","for"]);
 function words(value){return String(value||"").toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu," ").split(/\s+/u).filter(x=>[...x].length>1&&!STOP.has(x));}
 function buildReport(rows,business,nowValue){
  const now=nowValue instanceof Date?nowValue:new Date(nowValue||Date.now());
  const source=Array.isArray(rows)?rows:[];
  const categoryWords=[...new Set([business?.business_type,business?.niche,...(Array.isArray(business?.services)?business.services:[])].flatMap(words))];
  const locationWords=words(business?.location);
  const dated=[],undated=[],stale=[],notBuyer=[],notRelevant=[];
  for(const row of source){
   const published=row.published_at?new Date(row.published_at):null;
   if(!published||!Number.isFinite(published.getTime())){undated.push(row);continue;}
   const age=now.getTime()-published.getTime();
   if(age<0||age>30*86400000){stale.push(row);continue;}
   // Search queries describe what we asked the provider; they are not evidence authored by a buyer.
   const text=[row.title,row.snippet].filter(Boolean).join(" ");
   if(!BUYER_INTENT.test(text)||EXCLUDE.test(text)){notBuyer.push(row);continue;}
   const categoryMatch=!categoryWords.length||categoryWords.some(w=>text.toLowerCase().includes(w));
   const locationMatch=!locationWords.length||locationWords.some(w=>text.toLowerCase().includes(w));
   if(!categoryMatch||!locationMatch){notRelevant.push(row);continue;}
   dated.push(row);
  }
  const domains=[...new Set(dated.map(x=>String(x.domain||"").toLowerCase()).filter(Boolean))];
  const days=dated.map(x=>Math.floor((now.getTime()-new Date(x.published_at).getTime())/86400000));
  const newest=days.length?Math.min(...days):null;
  let status="No current evidence";
  if(dated.length)status="Research candidates found";
  if(dated.length>=3&&domains.length>=2)status="Multiple sources to review";
  return {status,metrics:{scanned:source.length,datedRelevant:dated.length,uniqueDomains:domains.length,undated:undated.length,stale:stale.length,notBuyerIntent:notBuyer.length,notCategoryOrLocationRelevant:notRelevant.length,newestDaysAgo:newest},candidates:dated.slice(0,8).map(x=>({title:String(x.title||"Untitled result").slice(0,180),url:x.url||"",domain:x.domain||"Unknown source",publishedAt:x.published_at,query:x.query||""}))};
 }
 root.UrbanLeadsDemandIntelligence={buildReport};
})(typeof window!=="undefined"?window:globalThis);
