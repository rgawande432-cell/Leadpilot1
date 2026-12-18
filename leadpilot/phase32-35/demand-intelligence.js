(function(root){
 "use strict";
 const DAY=86400000;
 const BUYER_INTENT=/(looking for|need a|need an|need someone|need some|want to buy|want to hire|where can i buy|anyone selling|recommend (a|an|some)|suggest (a|an|some)|requirement for|require (a|an)|looking to purchase|price for|quote for|quotation for|request (a |an )?(quote|quotation)|available in|available near|urgent requirement|koi.*chahiye|mujhe.{0,50}chahiye|ghar banwana hai|ghar banane ke liye contractor chahiye|मुझे.{0,50}(चाहिए|खरीदना है|करवाना है)|मला.{0,50}(पाहिजे|हवे|घ्यायचे आहे|करायचे आहे))/iu;
 const EXCLUDE=/(job vacancy|hiring|course|webinar|tutorial|how to become|digital marketing services|agency services|sell your|we offer|our services|press release|news article)/i;
 const STOP=new Set(["looking","need","want","business","services","service","shop","store","company","india","near","with","from","that","this","your","have","under","over","best","good","and","the","for","request","quote","quotation","available","price","urgent","anyone","selling","recommend","suggest","requirement","buy","purchase","hire","someone","some","where","please","kindly","help","nearby","looking"]);
 function words(value){return String(value||"").toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu," ").split(/\s+/u).filter(x=>[...x].length>1&&!STOP.has(x));}
 function isPublicPostUrl(value){
  try{
   const url=new URL(String(value||""));
   if(url.protocol!=="https:"||!url.hostname||url.username||url.password)return false;
   const host=url.hostname.toLowerCase().replace(/^www\./,""),path=url.pathname.toLowerCase();
   const on=(domain)=>host===domain||host.endsWith("."+domain);
   const parts=path.split("/").filter(Boolean);
   if(on("bsky.app"))return parts.length>=4&&parts[0]==="profile"&&parts[2]==="post";
   if(on("linkedin.com"))return (parts[0]==="posts"&&parts.length>=2)||(parts[0]==="feed"&&parts[1]==="update"&&path.includes("urn:li:activity:"));
   if(on("x.com")||on("twitter.com"))return parts.length>=3&&parts[1]==="status"&&/^\d+$/.test(parts[2]);
   if(on("quora.com"))return parts.length>=1&&!["profile","topic","space","search","settings","about","contact","business","login","signup"].includes(parts[0]);
   return false;
  }catch{return false;}
 }
 function buildReport(rows,business,nowValue){
  const now=nowValue instanceof Date?nowValue:new Date(nowValue||Date.now());
  const source=Array.isArray(rows)?rows:[];
  const categoryWords=[...new Set([business?.business_type,business?.niche,...(Array.isArray(business?.services)?business.services:[])].flatMap(words))];
  const indiaStates=new Set(["andhra pradesh","arunachal pradesh","assam","bihar","chhattisgarh","goa","gujarat","haryana","himachal pradesh","jharkhand","karnataka","kerala","madhya pradesh","maharashtra","manipur","meghalaya","mizoram","nagaland","odisha","punjab","rajasthan","sikkim","tamil nadu","telangana","tripura","uttar pradesh","uttarakhand","west bengal","delhi","jammu and kashmir","ladakh","puducherry"]);
  const locationParts=String(business?.location||"").split(/[;|]/).flatMap(area=>area.split(",")).map(part=>part.trim()).filter(part=>part&& !["india","bharat"].includes(part.toLowerCase())&&!indiaStates.has(part.toLowerCase()));
  const locationWords=[...new Set(locationParts.flatMap(words))];
  const current=[],previous=[],undated=[],stale=[],future=[],notBuyer=[],notRelevant=[];
  const seenSources=new Set();
  let duplicateSources=0,invalidSourceUrls=0;
  for(const row of source){
   let sourceKey="";
   try{
    const parsed=new URL(String(row.url||""));
    if(!isPublicPostUrl(parsed.href))throw new Error("not an approved public customer post URL");
    parsed.hash="";
    for(const key of [...parsed.searchParams.keys()])if(/^utm_/i.test(key)||["fbclid","gclid","mc_cid","mc_eid"].includes(key.toLowerCase()))parsed.searchParams.delete(key);
    sourceKey=parsed.href;
   }catch{invalidSourceUrls++;continue;}
   if(seenSources.has(sourceKey)){duplicateSources++;continue;}
   seenSources.add(sourceKey);
   const published=row.published_at?new Date(row.published_at):null;
   if(!published||!Number.isFinite(published.getTime())){undated.push(row);continue;}
   const age=now.getTime()-published.getTime();
   if(age<0){future.push(row);continue;}
   if(age>60*DAY){stale.push(row);continue;}
   // Search queries describe what we asked the provider; they are not evidence authored by a buyer.
   const text=[row.title,row.snippet].filter(Boolean).join(" ");
   if(!BUYER_INTENT.test(text)||EXCLUDE.test(text)){notBuyer.push(row);continue;}
   const lower=text.toLowerCase();
   const categoryMatch=!categoryWords.length||categoryWords.some(w=>lower.includes(w));
   const locationMatch=!locationWords.length||locationWords.some(w=>lower.includes(w));
   if(!categoryMatch||!locationMatch){notRelevant.push(row);continue;}
   if(age<=30*DAY)current.push(row);else previous.push(row);
  }
  const domains=[...new Set(current.map(x=>String(x.domain||"").toLowerCase()).filter(Boolean))];
  const previousDomains=[...new Set(previous.map(x=>String(x.domain||"").toLowerCase()).filter(Boolean))];
  const days=current.map(x=>Math.floor((now.getTime()-new Date(x.published_at).getTime())/DAY));
  const newest=days.length?Math.min(...days):null;
  const topicCounts=new Map();
  for(const row of current){
   const text=[row.title,row.snippet].filter(Boolean).join(" ");
   for(const token of words(text)){
    if(categoryWords.includes(token)||locationWords.includes(token))continue;
    topicCounts.set(token,(topicCounts.get(token)||0)+1);
   }
  }
  const topics=[...topicCounts.entries()].filter(([,count])=>count>=2).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([term,count])=>({term,count}));
  const trendReady=current.length>=3&&previous.length>=3&&domains.length>=2&&previousDomains.length>=2;
  let trend={status:"insufficient_data",direction:"insufficient",label:"Insufficient sample",currentPeriodCount:current.length,previousPeriodCount:previous.length,changePercent:null};
  if(trendReady){
   const changePercent=Math.round(((current.length-previous.length)/previous.length)*100);
   const direction=current.length>previous.length*1.2?"up":current.length<previous.length*.8?"down":"stable";
   trend={status:"measurable_sample",direction,label:direction==="up"?"Higher than previous 30 days":direction==="down"?"Lower than previous 30 days":"Stable vs previous 30 days",currentPeriodCount:current.length,previousPeriodCount:previous.length,changePercent};
  }
  let status="No current evidence";
  if(current.length)status="Research candidates found";
  if(current.length>=3&&domains.length>=2)status="Multiple sources to review";
  const targetArea=String(business?.location||"India").trim()||"India";
  const location={targetArea,matchedPosts:current.length,totalCandidates:current.length,scope:locationWords.length?"Target-area source-text matches":"Nationwide discovery"};
  const recommendations=[];
  if(!current.length){
   recommendations.push({title:"Wait for qualifying evidence",detail:"No fresh public buyer-request posts matched this business and location. Do not infer demand from raw search volume."});
   recommendations.push({title:"Keep source coverage healthy",detail:"Continue approved public-post searches and review source quality before widening the target area."});
  }else if(current.length<3||domains.length<2){
   recommendations.push({title:"Review the small evidence sample",detail:"Manually inspect each source. There is not enough independent evidence to claim a market-wide trend."});
   recommendations.push({title:"Test one focused content idea",detail:"Use only the actual customer wording in these posts to draft a relevant FAQ or product page, then measure real enquiries separately."});
  }else{
   recommendations.push({title:"Turn observed topics into content tests",detail:"Use recurring words in the source posts to prepare a focused FAQ, product page or offer. Track actual enquiries separately."});
   recommendations.push({title:"Keep monitoring before changing spend",detail:"The trend compares only dated, category- and location-matched public posts from two 30-day periods; it is not a market-size estimate."});
  }
  if(trend.direction==="up")recommendations.push({title:"Review the recent increase",detail:"The qualifying post count is higher than the previous period. Confirm the sources manually before increasing marketing spend."});
  if(trend.direction==="down")recommendations.push({title:"Investigate the lower activity",detail:"The qualifying post count is lower than the previous period. Check source coverage before treating this as falling market demand."});
  return {status,metrics:{scanned:source.length,datedRelevant:current.length,uniqueDomains:domains.length,duplicateSources,invalidSourceUrls,undated:undated.length,stale:stale.length,future:future.length,notBuyerIntent:notBuyer.length,notCategoryOrLocationRelevant:notRelevant.length,previousPeriodRelevant:previous.length,previousPeriodDomains:previousDomains.length,newestDaysAgo:newest},trend,topics,location,recommendations,candidates:current.slice(0,8).map(x=>({title:String(x.title||"Untitled result").slice(0,180),url:x.url||"",domain:x.domain||"Unknown source",publishedAt:x.published_at,query:x.query||""}))};
 }
 root.UrbanLeadsDemandIntelligence={buildReport};
})(typeof window!=="undefined"?window:globalThis);
