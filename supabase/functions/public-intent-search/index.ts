import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const norm=(s:unknown)=>String(s||"").toLowerCase().replace(/\s+/g," ").trim();
const xmlDecode=(s:string)=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#39;/g,"'");
const parseRss=(xml:string,provider:string)=>[...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map(m=>{
 const block=m[1];const field=(tag:string)=>xmlDecode((block.match(new RegExp("<"+tag+"[^>]*>([\\s\\S]*?)<\\/"+tag+">","i"))||[])[1]||"").trim();
 return {title:field("title"),url:field("link"),date:field("pubDate"),description:field("description"),domain:provider};
}).filter(x=>x.title&&x.url);
const fetchTimed=async(url:URL,headers:Record<string,string>,timeoutMs=6000)=>{
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
 try{return await fetch(url,{headers,signal:controller.signal});}finally{clearTimeout(timer);}
};
const generic=new Set(["service","services","business","businesses","shop","shops","store","stores","company","companies","local","agency","agencies","pune","india","best","top","product","products","construction","contractor","contractors"]);
const buyingIntent=(text:string)=>{
 const t=norm(text);
 if(/(top\s*\d+|best\s*\d+|list of|guide to|how to|tips for|review of|comparison|ranked|directory|market report|industry news|case study|success story|trend(?:s)?|what is|explained|definition)/i.test(t))return "research";
 if(/(looking for|searching for|need (?:a|an|some)?|want to buy|want to hire|buying|purchase|hire|quote (?:for|from)|quotation|price (?:for|of)|cost of|request(?:ing)? (?:a|for)|seeking|available for|enquir(?:y|ies)|inquir(?:y|ies)|can anyone recommend|any recommendations|where can i (?:buy|find|get|book|hire)|where to (?:buy|find|get)|recommend (?:a|an|some)|suggest (?:a|an|some)|which (?:shop|store|provider|service)|how much (?:does|is|are)|chahiye|kharid(?:n|na|ni)|mangwana|खरीदना|खरीदनी|खरीदने|मुझे .* चाहिए|कोटेशन|कीमत|दाम)/i.test(t))return "explicit";
 if(/(anyone (?:know|recommend)|can anyone help|where (?:can|do) i (?:find|get)|recommendation|recommend|suggest|which (?:one|option)|options for|price range|quote|how much|kahan milega|kaha milega|kahan se (?:buy|kharid)|कहाँ मिलेगा|कहां मिलेगा|कहाँ खरीद|कहां खरीद|कौन (?:सा|सी)|किससे (?:खरीद|मिलेगा)|कितने (?:का|की)|कितना (?:है|पड़ेगा)|कोई (?:दुकान|सुझाव|रिकमेंड)/i.test(t))return "question";
 return "research";
};
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"POST required"},405);
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY");
 if(!url||!anon)return json({error:"Supabase configuration missing"},500);
 const auth=req.headers.get("Authorization")||"";
 const client=createClient(url,anon,{global:{headers:{Authorization:auth}}});
 const {data:{user},error}=await client.auth.getUser();
 if(error||!user)return json({error:"Sign-in required"},401);
 let body;try{body=await req.json();}catch{return json({error:"Invalid JSON"},400);}
 const businessId=String(body.business_id||"");if(!businessId)return json({error:"business_id required"},400);
 const {data:business,error:bErr}=await client.from("businesses").select("id,name,owner_user_id,business_type,niche,description,location,services,audience").eq("id",businessId).single();
 if(bErr||!business||business.owner_user_id!==user.id)return json({error:"Business access denied"},403);
 const {data:source,error:sourceErr}=await client.from("ai_discovery_sources").select("enabled,terms_reviewed").eq("source_key","gdelt_free_news_search").maybeSingle();
 if(sourceErr)return json({status:"source_catalog_error",error:"Source permission status could not be checked."},503);
 const niche=business.niche||business.business_type||business.name,area=String(body.area||business.location||"India");
 const services=(business.services||[]).slice(0,4).join(" ")||niche;
 const query='"'+niche+'" "'+area+'"';
 const terms=[...new Set([business.niche,business.business_type,...(business.services||[]),...(body.keywords||[])].filter(Boolean).map((t:string)=>String(t).trim()).filter((t:string)=>t.length>=3))].slice(0,6);
 const termChecks=[...new Set(terms.flatMap((term:string)=>[norm(term),...norm(term).split(/[^a-z0-9]+/).filter((token:string)=>token.length>=4)]))].filter((term:string)=>term.length>=4&&!generic.has(term));
 const areaChecks=[norm(area),...norm(area).split(/[^a-z0-9]+/).filter((token:string)=>token.length>=3)].filter(Boolean);
 let articles:any[]=[],provider="",errors:string[]=[];
 // GDELT is optional and disabled in this project; it must not block free RSS fallback.
 if(source?.enabled&&source?.terms_reviewed){
  try{
   const endpoint=new URL("https://api.gdeltproject.org/api/v2/doc/doc");
   endpoint.searchParams.set("query",query);endpoint.searchParams.set("mode","ArtList");endpoint.searchParams.set("format","json");endpoint.searchParams.set("maxrecords","20");endpoint.searchParams.set("timespan","7d");endpoint.searchParams.set("sort","DateDesc");
   const response=await fetchTimed(endpoint,{"Accept":"application/json"},8000);
   if(response.ok){const data=await response.json();if(Array.isArray(data.articles)&&data.articles.length){articles=data.articles.map((x:any)=>({title:x.title||"",url:x.url||"",date:x.seendate||"",description:x.description||"",domain:x.domain||"GDELT"}));provider="GDELT Project";}else errors.push("GDELT returned no articles.");}
   else errors.push("GDELT HTTP "+response.status);
  }catch(e){errors.push("GDELT unavailable: "+String(e instanceof Error?e.message:e));}
 }else errors.push("GDELT disabled; using free RSS fallback.");
 if(!articles.length){
  const rssQueries=[query,...terms.slice(0,3).map((term:string)=>'"'+term+'" "'+area+'"'),...terms.slice(0,2).map((term:string)=>'"'+term+'" (looking for OR need OR quote OR recommend) "'+area+'"')].slice(0,5);
  const providers=[{name:"Google News RSS",makeUrl:(q:string)=>{const u=new URL("https://news.google.com/rss/search");u.searchParams.set("q",q+" when:14d");u.searchParams.set("hl","en-IN");u.searchParams.set("gl","IN");u.searchParams.set("ceid","IN:en");return u;}},{name:"Bing News RSS",makeUrl:(q:string)=>{const u=new URL("https://www.bing.com/news/search");u.searchParams.set("q",q);u.searchParams.set("format","rss");u.searchParams.set("setlang","en-IN");return u;}}];
  for(const sourceProvider of providers){
   const attempts=await Promise.allSettled(rssQueries.map(async(q:string)=>{const response=await fetchTimed(sourceProvider.makeUrl(q),{"Accept":"application/rss+xml, application/xml, text/xml"},6000);if(!response.ok)throw new Error(sourceProvider.name+" HTTP "+response.status);return parseRss(await response.text(),sourceProvider.name);}));
   const found=attempts.filter(x=>x.status==="fulfilled").flatMap(x=>(x as PromiseFulfilledResult<any[]>).value);
   if(found.length){articles=found;provider=sourceProvider.name+" fallback";break;}
   errors.push(sourceProvider.name+" returned no usable results.");
  }
 }
 const uniqueMap=new Map<string,any>();
 for(const item of articles){try{const parsed=new URL(item.url);if(!["http:","https:"].includes(parsed.protocol))continue;uniqueMap.set(parsed.href,{title:item.title||"",url:parsed.href,domain:item.domain||parsed.hostname,date:item.date||item.seendate||"",description:item.description||""});}catch{}}
 const unique=[...uniqueMap.values()];
 const results=unique.slice(0,25).map(r=>{
  const text=norm([r.title,r.description,r.domain].join(" "));
  const matched=termChecks.filter((term:string)=>text.includes(term)).slice(0,8);
  const areaMatch=areaChecks.some((term:string)=>term.length>=3&&text.includes(term));
  const intent=buyingIntent(text);
  const eligible=matched.length>0&&areaMatch&&(intent==="explicit"||intent==="question");
  return {query,title:r.title,url:r.url,snippet:r.description,source_domain:r.domain,date:r.date,matched_terms:matched,area_match:areaMatch,intent_type:intent,eligible_for_review:eligible,review_reason:eligible?"Business terms, target-area mention and buyer-intent wording matched.":!matched.length?"Business relevance not verified.":!areaMatch?"Target area not verified in result text.":"No clear buying-intent wording; research only."};
 });
 return json({status:"candidates_found",provider:provider||"free RSS fallback",business:{name:business.name,area,niche,services},queries:[query],results,count:results.length,eligible_count:results.filter(r=>r.eligible_for_review).length,external_search_errors:errors.slice(0,5),attribution:"Public-news RSS/GDELT candidate discovery. Links point to original publishers.",warning:"Candidates are public signals, not confirmed customers or CRM enquiries. Relevance, area and buying intent must be reviewed; no contacts are scraped or fabricated."});
});
