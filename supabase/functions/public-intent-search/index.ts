import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { isFreshPublishedDate } from "./freshness.ts";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const norm=(s:unknown)=>String(s||"").toLowerCase().replace(/\s+/g," ").trim();
const generic=new Set(["service","services","business","businesses","shop","shops","store","stores","company","companies","local","agency","agencies","pune","india","best","top","product","products"]);
const intentPattern=/(looking for|searching for|in need of|need help finding|need (?:a|an|some|one)?\s*[a-z][a-z0-9 -]{1,45}|want (?:a|an|some|to buy|to purchase|to hire)|want to buy|want to hire|buying|purchase|hire|quote (?:for|from)|quotation|price (?:for|of)|cost of|request(?:ing)? (?:a|for)|seeking|can anyone recommend|any recommendations|where can i (?:buy|find|get|book|hire)|where to (?:buy|find|get)|recommend (?:a|an|some)|suggest (?:a|an|some)|which (?:shop|store|provider|service)|how much (?:does|is|are)|chahiye|kharid(?:n|na|ni)|mangwana|खरीदना|खरीदनी|खरीदने|मुझे .* चाहिए|कोटेशन|कीमत|दाम)/i;
const questionPattern=/(anyone (?:know|recommend)|can anyone recommend|any recommendations|where can i (?:buy|find|get)|which (?:shop|store|provider)|how much|price (?:for|of)|quote for|कहाँ मिलेगा|कहां मिलेगा|कौन (?:सा|सी))/i;
const sellerOrProcurement=/(contact us for|we provide|we offer|our services|our company|call now|dm us|whatsapp us|book now|available now|limited offer|special offer|visit our (?:store|shop|website)|follow us|message us|manufacturer|dealer|supplier|subcontractors?|vendors?|labou?rs?|manpower|tender|purchase order|rfq|job opening|hiring now)/i;
const isPublicCustomerPostUrl=(value:string)=>{try{const u=new URL(value);if(!["http:","https:"].includes(u.protocol))return false;const h=u.hostname.toLowerCase().replace(/^www\./,""),p=u.pathname.toLowerCase();const allowed=(d:string)=>h===d||h.endsWith("."+d);if(allowed("bsky.app"))return /\/profile\/[^/]+\/post\/[^/]+/.test(p);if(allowed("facebook.com"))return /\/groups\/[^/]+\/(posts|permalink)\//.test(p)||/\/permalink\.php$/.test(p)&&!!u.searchParams.get("story_fbid");if(allowed("linkedin.com"))return /\/posts\//.test(p)||/\/feed\/update\/urn:li:activity:/.test(p);if(allowed("x.com")||allowed("twitter.com"))return /\/status\/\d+/.test(p);if(allowed("instagram.com"))return /\/(p|reel)\/[a-z0-9_-]+/.test(p);if(allowed("quora.com"))return p.split("/").filter(Boolean).length>=2;return false;}catch{return false;}};
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});if(req.method!=="POST")return json({error:"POST required"},405);
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(!url||!anon||!service)return json({error:"Supabase configuration missing"},500);
 const auth=req.headers.get("Authorization")||"",client=createClient(url,anon,{global:{headers:{Authorization:auth}}});const {data:{user},error}=await client.auth.getUser();if(error||!user)return json({error:"Sign-in required"},401);
 let body:any;try{body=await req.json();}catch{return json({error:"Invalid JSON"},400);}
 const businessId=String(body.business_id||"");if(!businessId)return json({error:"business_id required"},400);
 const {data:business,error:bErr}=await client.from("businesses").select("id,name,owner_user_id,business_type,niche,description,location,services,audience").eq("id",businessId).single();if(bErr||!business||business.owner_user_id!==user.id)return json({error:"Business access denied"},403);
 const admin=createClient(url,service,{auth:{persistSession:false}});
 const {data:sources,error:sourceErr}=await admin.from("ai_discovery_sources").select("source_key,enabled,terms_reviewed").in("source_key",["tavily_search","bluesky_public_search"]);if(sourceErr)return json({status:"source_catalog_error",error:"Customer-post source permission status could not be checked."},503);
 const tavilySource=(sources||[]).find((x:any)=>x.source_key==="tavily_search"),blueskySource=(sources||[]).find((x:any)=>x.source_key==="bluesky_public_search");
 const key=Deno.env.get("TAVILY_API_KEY"),tavilyReady=!!tavilySource?.enabled&&!!tavilySource?.terms_reviewed&&!!key,blueskyReady=!!blueskySource?.enabled&&!!blueskySource?.terms_reviewed;
 const provider=tavilyReady?"tavily":blueskyReady?"bluesky":"none";
 if(provider==="none")return json({status:"provider_disconnected",message:"No approved customer-post search provider is connected. News and article sources are never used."},503);
 if(provider==="tavily"){
  const globalHealth=await admin.from("ai_discovery_source_health").select("last_success_at").eq("source_key","tavily_search").not("last_success_at","is",null).order("last_success_at",{ascending:false}).limit(1).maybeSingle();
  if(globalHealth.error)return json({status:"provider_error",error:"Could not verify the shared free-search usage limit."},503);
  const lastSuccess=globalHealth.data?.last_success_at?Date.parse(globalHealth.data.last_success_at):0;
  if(lastSuccess&&Date.now()-lastSuccess<60*60*1000)return json({status:"search_deferred_by_shared_free_quota",message:"The shared free search limit allows one search per hour across all businesses. Try again after the hourly window."});
 }
 const niche=business.niche||business.business_type||business.name,area=String(body.area||business.location||"India");
 const terms=[...new Set([business.niche,business.business_type,...(business.services||[]),...(Array.isArray(body.keywords)?body.keywords:[])].filter(Boolean).map((t:string)=>String(t).trim()).filter((t:string)=>t.length>=3&&!generic.has(norm(t))))].slice(0,6);
 const termChecks=[...new Set(terms.flatMap((term:string)=>[norm(term),...norm(term).split(/[^a-z0-9]+/).filter((token:string)=>token.length>=4)]))].filter((term:string)=>term.length>=4&&!generic.has(term));
 const intentQueries=Array.isArray(body.intent_queries)?body.intent_queries.map((v:string)=>String(v).trim()).filter(Boolean).slice(0,3).map((q:string)=>q.slice(0,55)):[];
 const requested=String(body.query||"").trim().slice(0,220),intentQuery='"'+niche+'" "'+area+'" ("looking for" OR "need" OR "recommend" OR "request a quote" OR "quotation" OR "chahiye" OR "मुझे चाहिए")';
 const expandedQuery=requested||(intentQueries.length?intentQueries.map((q:string)=>'"'+q.replace(/"/g,"")+'"').join(" OR "):intentQuery);
 const query=provider==="tavily"?("(site:facebook.com/groups/ OR site:linkedin.com/posts/ OR site:x.com/ OR site:instagram.com/p/ OR site:quora.com/) "+expandedQuery).slice(0,300):[area,niche,requested,...intentQueries].filter(Boolean).join(" ").slice(0,250);
 let posts:any[]=[];
 if(provider==="tavily"){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
  try{
   const response=await fetch("https://api.tavily.com/search",{method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json","Accept":"application/json"},signal:controller.signal,body:JSON.stringify({query,search_depth:"basic",topic:"general",max_results:12,include_answer:false,include_raw_content:false})});
   if(!response.ok)return json({status:"provider_error",provider:"Tavily customer-post search",error:"Search unavailable: HTTP "+response.status},response.status===429?429:503);
   const data=await response.json();if(!Array.isArray(data?.results))return json({status:"provider_error",provider:"Tavily customer-post search",error:"Search provider returned an unexpected response."},502);
   posts=data.results.map((x:any)=>({title:x.title||"",url:x.url||"",date:x.published_date||"",description:x.content||"",domain:(()=>{try{return new URL(x.url).hostname}catch{return "Tavily"}})()})).filter((x:any)=>x.title&&x.url&&isPublicCustomerPostUrl(x.url));
  }catch(e){return json({status:"provider_error",provider:"Tavily customer-post search",error:"Customer-post search unavailable: "+String(e instanceof Error?e.message:e)+". No news fallback is used."},503);}finally{clearTimeout(timer);}
 }else{
  const queries=[query,area+" looking for "+niche,area+" need "+niche].slice(0,3);
  for(const q of queries){
   const endpoint=new URL("https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts");endpoint.searchParams.set("q",q.slice(0,250));endpoint.searchParams.set("limit","25");endpoint.searchParams.set("sort","latest");
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
   try{
    const response=await fetch(endpoint.toString(),{headers:{"Accept":"application/json"},signal:controller.signal});
    if(!response.ok)return json({status:"provider_error",provider:"Bluesky public customer-post search",error:"Search unavailable: HTTP "+response.status},503);
    const data=await response.json();if(!Array.isArray(data?.posts))return json({status:"provider_error",provider:"Bluesky public customer-post search",error:"Search provider returned an unexpected response."},502);
    posts.push(...data.posts.map((post:any)=>{const text=String(post?.record?.text||"").trim(),handle=String(post?.author?.handle||""),rkey=String(post?.uri||"").split("/").pop();if(!text||!handle||!rkey)return null;return {title:text.slice(0,300),url:"https://bsky.app/profile/"+encodeURIComponent(handle)+"/post/"+encodeURIComponent(rkey),date:post.indexedAt||post.record?.createdAt||"",description:text,domain:"bsky.app"};}).filter((x:any)=>!!x));
   }catch(e){return json({status:"provider_error",provider:"Bluesky public customer-post search",error:"Customer-post search unavailable: "+String(e instanceof Error?e.message:e)},503);}finally{clearTimeout(timer);}
  }
 }
 posts=posts.filter((x:any)=>x.title&&x.url&&isPublicCustomerPostUrl(x.url));
 const areaNorm=norm(area),results=posts.map(post=>{const text=norm(post.title+" "+post.description),matched=termChecks.filter((term:string)=>text.includes(term)).slice(0,8),areaMatch=text.includes(areaNorm)||areaNorm.split(/[^a-z0-9]+/).filter((x:string)=>x.length>=3).some((x:string)=>text.includes(x)),directIntent=intentPattern.test(text),seller=sellerOrProcurement.test(text),fresh=isFreshPublishedDate(post.date),eligible=matched.length>0&&areaMatch&&directIntent&&!seller&&fresh;return {query,title:post.title,url:post.url,snippet:post.description,source_domain:post.domain,date:post.date,matched_terms:matched,area_match:areaMatch,intent_type:eligible?(questionPattern.test(text)?"question":"explicit"):"research",eligible_for_review:eligible,review_reason:eligible?"Public customer-authored post URL, business terms, target area and direct buying language matched.":seller?"Seller promotion or vendor/procurement post rejected.":!fresh?"Post is older than the 21-day freshness window.":!matched.length?"Business/product relevance not verified.":!areaMatch?"Target area not verified in post text.":"No direct customer buying request found."};});
 const checkedAt=new Date().toISOString();
 const sourceKey=provider==="tavily"?"tavily_search":"bluesky_public_search";
 const providerLabel=provider==="tavily"?"Tavily public customer-post search":"Bluesky public customer-post search";
 const {error:healthWriteError}=await admin.from("ai_discovery_source_health").upsert({business_id:businessId,source_key:sourceKey,last_checked_at:checkedAt,last_success_at:checkedAt,consecutive_failures:0,status:"healthy",notes:providerLabel+" completed successfully; results are unverified research candidates only. News/article URLs excluded."},{onConflict:"business_id,source_key"});
 if(healthWriteError)return json({status:"provider_health_write_error",error:"Search completed, but provider health could not be recorded."},503);
 const eligibleCount=results.filter(r=>r.eligible_for_review).length;
 return json({status:results.length?"research_candidates_found":"no_customer_posts_found",provider:providerLabel,research_only:true,business:{name:business.name,area,niche,services:business.services||[]},queries:[query],results,count:results.length,candidate_count:results.length,eligible_count:eligibleCount,external_search_errors:[],attribution:"Links point to original public user-authored community/social posts.",warning:"All results are unverified research candidates, not confirmed enquiries or CRM leads. eligible_for_review only means a candidate passed preliminary text checks and still requires human review. No contact details are scraped, inferred, or auto-contacted. News, articles, business promotions and generic webpages are excluded."});
});
