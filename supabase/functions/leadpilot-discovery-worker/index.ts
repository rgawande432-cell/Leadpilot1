import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { classify, norm } from "./classifier.js";
import { buildDiscoveryQueries, chooseBusinessCategory, cleanBusinessTerms, rotateDiscoveryQueries } from "./query-builder.js";
import { buildOpportunityRadar, buildResearchTrendRadar, buildMarketingExperiment, weeklyOpportunityFingerprint } from "./growth-intelligence.js";
import { parsePublicRss, buildRedditSearchRssUrl } from "./public-rss-adapters.js";
import { isSourceCoolingDown, sourceRunStatus } from "./source-health-policy.js";

const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-leadpilot-worker-token","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json = (body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});

const timeoutFetch = async (url:URL,headers:Record<string,string>,ms=6000) => {
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),ms);
  try{return await fetch(url,{headers,signal:controller.signal});}finally{clearTimeout(timer);}
};
const xmlDecode=(s:string)=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#39;/g,"'");
const parseRss=(xml:string,provider:string)=>{const blocks=[...xml.matchAll(/<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi)];return blocks.map(m=>{const block=m[2];const field=(tag:string)=>xmlDecode((block.match(new RegExp("<"+tag+"[^>]*>([\\s\\S]*?)</"+tag+">","i"))||[])[1]||"").replace(/<[^>]*>/g," ").trim();const atomLink=(block.match(/<link[^>]+href=["']([^"']+)["'][^>]*>/i)||[])[1]||"";return {title:field("title"),url:field("link")||atomLink,date:field("pubDate")||field("published")||field("updated"),description:field("description")||field("summary")||field("content"),domain:provider};}).filter(x=>x.title&&x.url);};
 
async function searchTavily(query:string){
 const key=Deno.env.get("TAVILY_API_KEY");if(!key)throw new Error("TAVILY_API_KEY missing");
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),12000);
 try{
  const r=await fetch("https://api.tavily.com/search",{method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json","Accept":"application/json"},signal:controller.signal,body:JSON.stringify({query:query.slice(0,300),search_depth:"basic",topic:"general",max_results:8,include_answer:false,include_raw_content:false})});
  if(!r.ok)throw new Error("Tavily HTTP "+r.status);
  const data=await r.json();
  if(!Array.isArray(data?.results))throw new Error("Tavily response missing results");
  return data.results.map((a:any)=>({title:a.title||"",url:a.url||"",date:a.published_date||"",description:a.content||"",domain:(()=>{try{return new URL(a.url).hostname}catch{return "Tavily"}})()})).filter((a:any)=>a.title&&a.url);
 }finally{clearTimeout(timer);}
}

async function searchGoogleNewsRss(query:string){
 const url=new URL("https://news.google.com/rss/search");url.searchParams.set("q",query.slice(0,250));url.searchParams.set("hl","en-IN");url.searchParams.set("gl","IN");url.searchParams.set("ceid","IN:en");
 const response=await timeoutFetch(url,{"Accept":"application/rss+xml, application/xml, text/xml","User-Agent":"UrbanLeadsFreeDiscovery/1.0"},9000);
 if(!response.ok)throw new Error("Google News RSS HTTP "+response.status);
 const xml=await response.text();if(!xml.includes("<item")&&!xml.includes("<entry"))throw new Error("Google News returned no RSS/Atom feed items (blocked, consent page, or provider error)");
 const rows=parseRss(xml,"google_news_rss").map((x:any)=>({...x,provider:"google_news_rss"}));
 return rows.slice(0,8).map((x:any)=>({...x,query}));
}

async function searchBingNewsRss(query:string){
 const url=new URL("https://www.bing.com/news/search");url.searchParams.set("q",query.slice(0,250));url.searchParams.set("format","rss");
 const response=await timeoutFetch(url,{"Accept":"application/rss+xml, application/xml, text/xml","User-Agent":"UrbanLeadsFreeDiscovery/1.0"},9000);
 if(!response.ok)throw new Error("Bing News RSS HTTP "+response.status);
 const xml=await response.text();if(!xml.includes("<item"))throw new Error("Bing News returned no RSS items (blocked, consent page, or provider error)");
 return parseRss(xml,"bing_news_rss").slice(0,8).map((x:any)=>({...x,provider:"bing_news_rss",query}));
}
async function searchGdelt(query:string){
 const url=new URL("https://api.gdeltproject.org/api/v2/doc/doc");url.searchParams.set("query",query.slice(0,250));url.searchParams.set("mode","ArtList");url.searchParams.set("format","json");url.searchParams.set("maxrecords","10");url.searchParams.set("timespan","7d");url.searchParams.set("sort","HybridRel");
 const response=await timeoutFetch(url,{"Accept":"application/json","User-Agent":"UrbanLeads Growth Research/1.0"},8000);
 if(!response.ok)throw new Error("GDELT HTTP "+response.status);
 const contentType=response.headers.get("content-type")||"";if(!contentType.includes("json"))throw new Error("GDELT non-JSON response");
 const data=await response.json();if(!Array.isArray(data?.articles))throw new Error("GDELT unexpected response");
 return data.articles.map((a:any)=>({title:a.title||"",url:a.url||"",date:a.seendate||a.date||"",description:a.description||"",domain:a.domain||(()=>{try{return new URL(a.url).hostname}catch{return "GDELT"}})(),provider:"gdelt"})).filter((a:any)=>a.title&&a.url);
}


async function searchSerper(query:string){
 const key=Deno.env.get("SERPER_API_KEY");if(!key)throw new Error("SERPER_API_KEY missing");
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),10000);
 try{
  const response=await fetch("https://google.serper.dev/search",{method:"POST",headers:{"X-API-KEY":key,"Content-Type":"application/json","Accept":"application/json"},signal:controller.signal,body:JSON.stringify({q:query.slice(0,300),num:8,gl:"in",hl:"en"})});
  if(!response.ok)throw new Error("Serper HTTP "+response.status);
  const data=await response.json();if(!Array.isArray(data?.organic))throw new Error("Serper response missing organic results");
  return data.organic.map((a:any)=>({title:a.title||"",url:a.link||"",date:a.date||"",description:a.snippet||"",domain:(()=>{try{return new URL(a.link).hostname}catch{return "Serper"}})(),provider:"serper"})).filter((a:any)=>a.title&&a.url);
 }finally{clearTimeout(timer);}
}

async function searchDuckDuckGoHtml(query:string){
 const url=new URL("https://html.duckduckgo.com/html/");url.searchParams.set("q",query.slice(0,300));
 const response=await timeoutFetch(url,{"Accept":"text/html","User-Agent":"Mozilla/5.0 (compatible; UrbanLeadsDiscovery/1.0)"},7000);
 if(!response.ok)throw new Error("DuckDuckGo HTTP "+response.status);
 const html=await response.text();
 if(!html.includes("result__a"))throw new Error("DuckDuckGo returned no parseable result blocks (may be rate-limited or blocked)");
 const decode=(s:string)=>xmlDecode(s.replace(/<[^>]+>/g,"").replace(/\s+/g," ").trim());
 const blocks=[...html.matchAll(/<div[^>]+class=["'][^"']*result[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi)].map(m=>m[1]);
 const results:any[]=[];
 for(const block of blocks){
  const a=block.match(/<a[^>]+class=["'][^"']*result__a[^"']*["'][^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i)||block.match(/<a[^>]+href=["']([^"']+)["'][^>]+class=["'][^"']*result__a[^"']*["'][^>]*>([\s\S]*?)<\/a>/i);
  if(!a)continue;
  let href=a[1];try{const parsed=new URL(href,"https://duckduckgo.com");const redirect=parsed.searchParams.get("uddg");href=redirect?decodeURIComponent(redirect):parsed.href;}catch{}
  const snippet=(block.match(/class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i)||[])[1]||"";
  const title=decode(a[2]),description=decode(snippet);
  if(title&&href.startsWith("http"))results.push({title,url:href,date:"",description,domain:(()=>{try{return new URL(href).hostname}catch{return "DuckDuckGo"}})(),provider:"duckduckgo"});
 }
 if(!results.length)throw new Error("DuckDuckGo page had no usable results (blocked/rate-limited or parser mismatch)");
 return results.slice(0,8);
}

async function searchDuckDuckGoLite(query:string){
 const url=new URL("https://lite.duckduckgo.com/lite/");url.searchParams.set("q",query.slice(0,300));
 const response=await timeoutFetch(url,{"Accept":"text/html","User-Agent":"Mozilla/5.0 (compatible; UrbanLeadsDiscovery/1.0)"},7000);
 if(!response.ok)throw new Error("DuckDuckGo Lite HTTP "+response.status);
 const html=await response.text();
 if(!html.includes("result-link")&&!html.includes("result__a"))throw new Error("DuckDuckGo Lite returned no parseable result links");
 const clean=(s:string)=>xmlDecode(s.replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim());
 const anchors=[...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
 const results:any[]=[];
 for(const a of anchors){const attrs=a[1],title=clean(a[2]);if(!/result-link|result__a/i.test(attrs)||!title)continue;const href=(attrs.match(/href=["']([^"']+)["']/i)||[])[1]||"";if(!href)continue;let target=href;try{const u=new URL(href,"https://duckduckgo.com");target=u.searchParams.get("uddg")||u.href;}catch{}if(!target.startsWith("http"))continue;results.push({title,url:target,date:"",description:"",domain:(()=>{try{return new URL(target).hostname}catch{return "DuckDuckGo"}})(),provider:"duckduckgo_public_search",query});}
 if(!results.length)throw new Error("DuckDuckGo Lite had no usable search result links");
 return results.slice(0,8);
}
async function searchDuckDuckGo(query:string){
 try{return await searchDuckDuckGoLite(query);}catch(liteError){try{return await searchDuckDuckGoHtml(query);}catch(htmlError){throw new Error("DDG Lite: "+String((liteError as any)?.message||liteError)+"; HTML fallback: "+String((htmlError as any)?.message||htmlError));}}
}
async function searchRedditPublicRss(query:string){
 const url=new URL(buildRedditSearchRssUrl(query));
 const response=await timeoutFetch(url,{"Accept":"application/rss+xml, application/xml, text/xml","User-Agent":"UrbanLeadsBuyerIntentResearch/1.0"},9000);
 if(!response.ok)throw new Error("Reddit public RSS HTTP "+response.status);
 const xml=await response.text();if(!xml.includes("<item")&&!xml.includes("<entry"))throw new Error("Reddit RSS empty or non-feed response");
 const rows=parsePublicRss(xml,"reddit_public_rss");if(!rows.length)throw new Error("Reddit RSS has no parseable items");
 return rows.slice(0,8).map(x=>({...x,provider:"reddit_public_rss",query}));
}
async function aiAnalyze(items:any[],business:any,area:string){
 const key=Deno.env.get("OPENAI_API_KEY"),model=Deno.env.get("OPENAI_MODEL");if(!key||!model||!items.length)return null;
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),8000);
 try{
  const payload=items.slice(0,12).map((x,i)=>({id:i,title:x.title,description:x.description||"",domain:x.domain||"",url:x.url}));
  const response=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},signal:controller.signal,body:JSON.stringify({model,instructions:"Buyer-intent evidence for local business lead discovery. Identify only an individual or prospective customer asking for a service/product for their own need: looking for a builder/contractor to construct their own house, asking for a construction quote or per-sq-ft cost, planning a renovation, or asking for a trusted provider. Exclude businesses advertising services, promotional posts, supplier/vendor/subcontractor/labour requests, tenders, project procurement, job hiring, product pages, SEO articles, news, directories and general research. A vendor asking for subcontractors is NOT a customer lead for a house-construction business. Never infer or invent identity/contact/purchase. Return JSON items [{id,relevance_score 0-100,intent_type explicit|question|research,summary,reason}]. A search result is only a potential signal; never a confirmed lead. Ground in actual text.",input:JSON.stringify({business:{name:business.name,type:business.business_type,niche:business.niche,services:business.services},area,results:payload}),max_output_tokens:900})});
  if(!response.ok)return null;const body=await response.json();const text=(Array.isArray(body.output)?body.output:[]).flatMap((o:any)=>Array.isArray(o.content)?o.content:[]).filter((c:any)=>c.type==="output_text").map((c:any)=>c.text||"").join("").trim();if(!text)return null;
  const parsed=JSON.parse(text);return Array.isArray(parsed.items)?parsed.items:null;
 }catch{return null;}finally{clearTimeout(timer);}
}
async function createDailyDraft(admin:any,biz:any,area:string,category:string,candidates:any[]){
 const cutoff=new Date(Date.now()-24*60*60*1000).toISOString();
 const prior=await admin.from("leadpilot_content_drafts").select("id").eq("business_id",biz.id).gte("created_at",cutoff).limit(1);
 if(prior.data?.length)return "already-created-today";
 const key=Deno.env.get("OPENAI_API_KEY"),model=Deno.env.get("OPENAI_MODEL");
 const context=candidates.slice(0,3).map((x:any)=>x.title).filter(Boolean).join(" | ");
 let title=category+" — local organic post",content="",mode="template";
 if(key&&model){
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),8000);
  try{
   const response=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},signal:controller.signal,body:JSON.stringify({model,instructions:"Create one helpful, non-spammy organic social post in English only for an Indian local business. Never invent discounts, prices, availability, testimonials, guarantees, certifications, or claims. Include a soft CTA to submit a genuine enquiry using the business's available contact/profile. Keep under 160 words. Return only post text.",input:JSON.stringify({business:{name:biz.name,type:biz.business_type,niche:biz.niche,description:biz.description,services:biz.services,area,phone:biz.phone||""},recent_public_topics:context}),max_output_tokens:400})});
   if(response.ok){const body=await response.json();content=(Array.isArray(body.output)?body.output:[]).flatMap((o:any)=>Array.isArray(o.content)?o.content:[]).filter((c:any)=>c.type==="output_text").map((c:any)=>c.text||"").join("").trim();if(content)mode="ai";}
  }catch{}finally{clearTimeout(timer);}
 }
 if(!content){const service=(biz.services||[]).find((x:any)=>String(x||"").trim())||biz.niche||biz.business_type||"हमारी सेवाएं";content="स्थानीय जानकारी / Local tip\n\n"+area+" में "+service+" के बारे में सोच रहे हैं? अपनी जरूरत, पसंद और बजट पहले स्पष्ट करें ताकि सही विकल्प चुनने में मदद मिले।\n\n"+(biz.name||"हमारा व्यवसाय")+" से अपनी genuine enquiry भेजें। कोई भी जानकारी या उपलब्धता संपर्क करके confirm करें."; }
 const saved=await admin.from("leadpilot_content_drafts").insert({business_id:biz.id,title,content,channel:"Organic social",status:"draft"}).select("id").single();
 if(saved.error)return "draft-save-error: "+saved.error.message;
 return mode==="ai"?"ai-draft-created":"template-draft-created";
}
async function createGrowthExperiment(admin:any,biz:any,area:string,category:string,opportunity:any){
 const cutoff=new Date(Date.now()-24*60*60*1000).toISOString();
 const prior=await admin.from("leadpilot_growth_experiments").select("id").eq("business_id",biz.id).gte("created_at",cutoff).limit(1);
 if(prior.data?.length)return "already-created-today";
 const draft=buildMarketingExperiment(category,area,opportunity);
 const key=Deno.env.get("OPENAI_API_KEY"),model=Deno.env.get("OPENAI_MODEL");
 if(key&&model){
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),6500);
  try{
   const res=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},signal:controller.signal,body:JSON.stringify({model,instructions:"Improve the 3 marketing message variants for a local Indian business. Do not invent discounts, prices, claims, testimonials, guarantees, stock, or availability. Keep each variant distinct and concise. Return valid JSON only: {variants:[{name,hook,body,cta}]} with exactly 3 variants. The CTA must invite an enquiry, not claim a sale.",input:JSON.stringify({business:{name:biz.name,category,area,description:biz.description,services:biz.services},opportunity:{theme:opportunity.theme,summary:opportunity.summary},draft_variants:draft.variants}),max_output_tokens:500})});
   if(res.ok){const body=await res.json();const txt=(Array.isArray(body.output)?body.output:[]).flatMap((o:any)=>Array.isArray(o.content)?o.content:[]).filter((c:any)=>c.type==="output_text").map((c:any)=>c.text||"").join("").trim();const parsed=JSON.parse(txt);if(Array.isArray(parsed.variants)&&parsed.variants.length===3)draft.variants=parsed.variants;}
  }catch{}finally{clearTimeout(timer);}
 }
 const saved=await admin.from("leadpilot_growth_experiments").insert({business_id:biz.id,opportunity_id:opportunity.id||null,hypothesis:draft.hypothesis,channel:draft.channel,variants:draft.variants,status:"draft"}).select("id").single();
 if(saved.error)return "experiment-save-error: "+saved.error.message;
 return "experiment-draft-created";
}
async function saveSourceHealth(admin:any,businessId:string,sourceKey:string,status:"healthy"|"degraded"|"failed"|"not_connected"|"disabled",notes:string){
 try{
  const old=await admin.from("ai_discovery_source_health").select("consecutive_failures,last_success_at").eq("business_id",businessId).eq("source_key",sourceKey).maybeSingle();
  const successful=status==="healthy"||status==="degraded";
  const payload={business_id:businessId,source_key:sourceKey,last_checked_at:new Date().toISOString(),last_success_at:successful?new Date().toISOString():old.data?.last_success_at||null,consecutive_failures:status==="failed"?(Number(old.data?.consecutive_failures||0)+1):0,status,notes:notes.slice(0,1000)};
  await admin.from("ai_discovery_source_health").upsert(payload,{onConflict:"business_id,source_key"});
 }catch{}
}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"POST required"},405);
 const url=Deno.env.get("SUPABASE_URL"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!service)return json({error:"Worker environment missing"},500);
 const token=req.headers.get("x-leadpilot-worker-token")||"";if(token.length<32)return json({error:"Unauthorized"},401);
 const admin=createClient(url,service);
 const auth=await admin.rpc("verify_leadpilot_discovery_worker_token",{p_token:token});if(auth.error||auth.data!==true)return json({error:"Unauthorized"},401);
 const {data:sources}=await admin.from("ai_discovery_sources").select("source_key,enabled,terms_reviewed").in("source_key",["tavily_search","serper_search","gdelt_free_news_search","duckduckgo_public_search","google_news_rss","bing_news_rss","reddit_public_rss"]);
 const tavilySource=(sources||[]).find((x:any)=>x.source_key==="tavily_search");
 const gdeltSource=(sources||[]).find((x:any)=>x.source_key==="gdelt_free_news_search");
 const ddgSource=(sources||[]).find((x:any)=>x.source_key==="duckduckgo_public_search");
 const serperSource=(sources||[]).find((x:any)=>x.source_key==="serper_search");
 const rssSource=(sources||[]).find((x:any)=>x.source_key==="google_news_rss");
 const bingSource=(sources||[]).find((x:any)=>x.source_key==="bing_news_rss");
 const redditSource=(sources||[]).find((x:any)=>x.source_key==="reddit_public_rss");
 const tavilyApproved=!!tavilySource?.enabled&&!!tavilySource?.terms_reviewed&&!!Deno.env.get("TAVILY_API_KEY");
 const gdeltApproved=!!gdeltSource?.enabled&&!!gdeltSource?.terms_reviewed;
 const ddgApproved=!!ddgSource?.enabled&&!!ddgSource?.terms_reviewed;
 const serperApproved=!!serperSource?.enabled&&!!serperSource?.terms_reviewed&&!!Deno.env.get("SERPER_API_KEY");
 const rssApproved=!!rssSource?.enabled&&!!rssSource?.terms_reviewed;
 const bingApproved=!!bingSource?.enabled&&!!bingSource?.terms_reviewed;
 const redditApproved=!!redditSource?.enabled&&!!redditSource?.terms_reviewed;
 const provider=(rssApproved||bingApproved||gdeltApproved||ddgApproved||redditApproved)?"free_multi":"none";
 const approved=provider!=="none";
 const claim=await admin.rpc("claim_leadpilot_discovery_jobs",{p_limit:1});if(claim.error)return json({error:claim.error.message},500);
 const jobs=claim.data||[],reports:any[]=[];
 await Promise.all(jobs.map(async(job:any)=>{
  const started=new Date().toISOString();let runId:string|null=null;
  try{
   const [{data:biz,error:bErr},{data:cfg,error:cErr}]=await Promise.all([
    admin.from("businesses").select("id,name,business_type,niche,description,location,services,audience").eq("id",job.business_id).single(),
    admin.from("ai_discovery_configs").select("*").eq("business_id",job.business_id).eq("status","active").single()
   ]);
   if(bErr||!biz||cErr||!cfg)throw new Error("Business or active discovery configuration missing");
   const run=await admin.from("ai_discovery_runs").insert({business_id:biz.id,config_id:cfg.id,status:"running",started_at:started,source_name:provider==="free_multi"?"Scheduled free-source RSS/GDELT discovery":"Scheduled scan — free sources not connected"}).select("id").single();
   if(run.error)throw run.error;runId=run.data.id;
   const category=chooseBusinessCategory(biz.niche,biz.business_type,biz.services||[]),area=cfg.area||biz.location||"India";
   const rawTerms=[biz.niche,biz.business_type,...(biz.services||[]),...(cfg.keywords||[])].filter(Boolean).map((t:string)=>String(t).trim().toLowerCase());
   const terms=cleanBusinessTerms(rawTerms);
   const allQueries=buildDiscoveryQueries(category,area,terms,{description:biz.description||"",audience:biz.audience||"",priceRanges:cfg.price_ranges||[],budget:cfg.budget||"",price:cfg.price||""});
   // Rotate a small query subset per job attempt: fewer external requests, broader coverage over successive scans.
   const rotationSeed=(Number(job.attempts||0)+Number(String(job.id||"").slice(-2).replace(/\D/g,"")||0)+new Date().getUTCDate())%allQueries.length;
   const queries=rotateDiscoveryQueries(allQueries,rotationSeed,6);
   let all:any[]=[],providerErrors:string[]=[],tavilySuccess=0,tavilyFailure=0,serperSuccess=0,serperFailure=0,gdeltSuccess=0,gdeltFailure=0,ddgSuccess=0,ddgFailure=0,rssSuccess=0,rssFailure=0,bingSuccess=0,bingFailure=0,redditSuccess=0,redditFailure=0;\n   let rssCooldown=false,bingCooldown=false,ddgCooldown=false,gdeltCooldown=false,redditCooldown=false;
   if(approved){
    // Run permitted free search sources in parallel. RSS/news items remain research, while web search can surface public intent posts.
    const healthRes=await admin.from("ai_discovery_source_health").select("source_key,status,consecutive_failures,last_checked_at").eq("business_id",biz.id).in("source_key",["google_news_rss","bing_news_rss","duckduckgo_public_search","gdelt_free_news_search","reddit_public_rss"]);
    const healthMap=new Map((healthRes.data||[]).map((h:any)=>[h.source_key,h]));
    rssCooldown=isSourceCoolingDown(healthMap.get("google_news_rss"));bingCooldown=isSourceCoolingDown(healthMap.get("bing_news_rss"));ddgCooldown=isSourceCoolingDown(healthMap.get("duckduckgo_public_search"));gdeltCooldown=isSourceCoolingDown(healthMap.get("gdelt_free_news_search"));redditCooldown=isSourceCoolingDown(healthMap.get("reddit_public_rss"));
    const tasks:any[]=[];
    if(rssApproved&&!rssCooldown)tasks.push(...queries.slice(0,1).map((query:string)=>({key:"google_news_rss",query,task:searchGoogleNewsRss(query)})));
    if(bingApproved&&!bingCooldown)tasks.push(...queries.slice(0,1).map((query:string)=>({key:"bing_news_rss",query,task:searchBingNewsRss(query)})));
    if(ddgApproved&&!ddgCooldown)tasks.push(...queries.slice(0,2).map((query:string)=>({key:"duckduckgo_public_search",query,task:searchDuckDuckGo(query)})));
    if(redditApproved&&!redditCooldown)tasks.push(...queries.slice(0,1).map((query:string)=>({key:"reddit_public_rss",query,task:searchRedditPublicRss(query)})));
    const results=await Promise.allSettled(tasks.map((x:any)=>x.task));
    for(let i=0;i<results.length;i++){const result=results[i],task=tasks[i];if(result.status==="fulfilled"){if(task.key==="google_news_rss")rssSuccess++;else if(task.key==="bing_news_rss")bingSuccess++;else if(task.key==="reddit_public_rss")redditSuccess++;else ddgSuccess++;all.push(...result.value);}else{if(task.key==="google_news_rss")rssFailure++;else if(task.key==="bing_news_rss")bingFailure++;else if(task.key==="reddit_public_rss")redditFailure++;else ddgFailure++;providerErrors.push(task.key+": "+String((result as any).reason?.message||result));}}
    if(all.length===0&&gdeltApproved&&!gdeltCooldown){
     const gdeltQueries=[category+" "+area+" looking OR need OR quote OR price OR recommend OR buy",category+" "+area];
     for(const gdeltQuery of gdeltQueries){try{const results=await searchGdelt(gdeltQuery);gdeltSuccess++;all.push(...results);if(results.length)break;}catch(e){gdeltFailure++;providerErrors.push("gdelt: "+String((e as any)?.message||e));}}
    }
    if(all.length===0&&providerErrors.length===0)providerErrors.push("Free sources returned no results for this scan.");
   }
   const unique=new Map<string,any>();
   for(const item of all){try{const u=new URL(item.url);if(!["http:","https:"].includes(u.protocol))continue;const key=u.href;const prev=unique.get(key);if(!prev||String(item.description||"").length>String(prev.description||"").length)unique.set(key,{...item,url:key});}catch{}}
   const candidates=[...unique.values()].slice(0,60);
   // Persist every collected web result separately from qualified leads. These are research candidates, not enquiries.
   if(candidates.length){const researchRows=candidates.map((item:any)=>({business_id:biz.id,job_id:job.id,run_id:runId,provider:String(item.provider||provider),query:String(item.query||queries[0]||""),title:String(item.title||"").slice(0,500),url:item.url,snippet:String(item.description||"").slice(0,4000),domain:String(item.domain||"").slice(0,250),published_at:String(item.date||"").slice(0,100),classification:"research_unqualified"}));
    const storedResearch=await admin.from("ai_discovery_search_results").upsert(researchRows,{onConflict:"business_id,url,job_id"});
    if(storedResearch.error)providerErrors.push("raw research save failed: "+storedResearch.error.message);
   }
   const [ai,contentDraftStatus]=await Promise.all([approved?aiAnalyze(candidates,biz,area):Promise.resolve(null),createDailyDraft(admin,biz,area,category,candidates)]);
   // Opportunity Radar: cluster buyer-intent evidence, persist grounded research themes, and create one owner-review experiment draft/day.
   const radarInput=candidates.map(item=>{const evidence=(item.title+" — "+(item.description||"")+" — "+item.domain+" — "+item.date).slice(0,2000);const h=classify(evidence,terms,area,item.date,true);return {title:item.title,description:item.description||"",url:item.url,domain:item.domain,intent:h.intent,matchedTerms:h.matched,areaMatch:h.areaMatch,fresh:h.fresh};});
   const radar=buildOpportunityRadar(radarInput,category,area);
   // GDELT news is not buyer intent. When intent radar is empty, surface low-confidence research topics separately.
   const researchRadar=candidates.some((item:any)=>item.provider==="gdelt")&&radar.length===0?buildResearchTrendRadar(candidates,category,area):[];
   const growthRadar=[...radar,...researchRadar].slice(0,4);
   const radarSaved:any[]=[];

   for(const opp of growthRadar){
    const fingerprint=weeklyOpportunityFingerprint(biz.id,opp.theme);
    const saveOpp=await admin.rpc("upsert_leadpilot_growth_opportunity",{p_business_id:biz.id,p_run_id:runId,p_fingerprint:fingerprint,p_theme:opp.theme,p_title:opp.title,p_summary:opp.summary,p_quality_score:opp.quality_score,p_signal_count:opp.signal_count,p_evidence_urls:opp.evidence_urls,p_recommended_action:opp.recommended_action});
    if(!saveOpp.error&&saveOpp.data){radarSaved.push({...opp,id:saveOpp.data});}
   }
   const experimentStatus=radarSaved.length?await createGrowthExperiment(admin,biz,area,category,radarSaved[0]):"no-qualified-opportunity";

   const tavilySourceStatus="disabled";
   const ddgSourceStatus=sourceRunStatus(ddgApproved,ddgSuccess,ddgFailure,ddgCooldown);
   const serperSourceStatus="disabled";
   const gdeltSourceStatus=sourceRunStatus(gdeltApproved,gdeltSuccess,gdeltFailure,gdeltCooldown);
   await saveSourceHealth(admin,biz.id,"tavily_search",tavilySourceStatus,"Tavily basic search "+tavilySuccess+"/"+(tavilySuccess+tavilyFailure)+" successful. "+providerErrors.slice(0,5).join(" | "));
   await saveSourceHealth(admin,biz.id,"serper_search",serperSourceStatus,"Serper Google web search disabled under free-only policy.");
   if(!rssCooldown)await saveSourceHealth(admin,biz.id,"google_news_rss",sourceRunStatus(rssApproved,rssSuccess,rssFailure),"Google News RSS free research source "+rssSuccess+"/"+(rssSuccess+rssFailure)+" successful. News is research, not confirmed intent. "+providerErrors.slice(0,5).join(" | "));
   if(!bingCooldown)await saveSourceHealth(admin,biz.id,"bing_news_rss",sourceRunStatus(bingApproved,bingSuccess,bingFailure),"Bing News RSS research "+bingSuccess+"/"+(bingSuccess+bingFailure)+" successful. News is research only. "+providerErrors.slice(0,5).join(" | "));
   await saveSourceHealth(admin,biz.id,"public_community_rss","disabled","Community-source scraping suspended pending permission review; not queried.");
   if(!ddgCooldown)await saveSourceHealth(admin,biz.id,"duckduckgo_public_search",ddgSourceStatus,"DuckDuckGo web search "+ddgSuccess+"/"+(ddgSuccess+ddgFailure)+" successful. Public results are unverified candidates. "+providerErrors.slice(0,5).join(" | "));
   if(!gdeltCooldown)await saveSourceHealth(admin,biz.id,"gdelt_free_news_search",gdeltSourceStatus,"GDELT news research "+gdeltSuccess+"/"+(gdeltSuccess+gdeltFailure)+" successful. News articles are research only. "+providerErrors.slice(0,5).join(" | "));
   if(!redditCooldown)await saveSourceHealth(admin,biz.id,"reddit_public_rss",!redditApproved?"disabled":sourceRunStatus(redditApproved,redditSuccess,redditFailure),"Reddit public RSS "+redditSuccess+"/"+(redditSuccess+redditFailure)+" successful. Pending terms review before use.");
   let savedCount=0,explicitCount=0,questionCount=0,newCount=0;
   // Prepare eligible records, then duplicate-check and write in batches instead of serial DB round-trips.
   const eligible:any[]=[];
   for(let i=0;i<candidates.length;i++){
    const item=candidates[i],evidence=(item.title+" — "+(item.description||"")+" — "+item.domain+" — "+item.date).slice(0,2000),heur=classify(evidence,terms,area,item.date,true),aiItem=ai?.find((x:any)=>Number(x.id)===i);
    const intent=heur.intent,heuristicScore=Math.round(Math.max(0,Math.min(100,heur.score))),matched=heur.matched;
    // AI enrichment is conservative: it may lower a heuristic score, never promote a weak signal.
    const aiRelevance=Number(aiItem?.relevance_score);
    const score=Number.isFinite(aiRelevance)?Math.min(heuristicScore,Math.max(0,Math.min(100,Math.round(aiRelevance)))):heuristicScore;
    if(["gdelt","bing_news_rss"].includes(String(item.provider||""))||heur.buyerRole!=="customer_or_buyer"||(intent!=="explicit"&&intent!=="question")||(aiItem&&aiItem.intent_type==="research")||score<70||matched.length===0||!heur.fresh||!heur.areaMatch)continue;
    const summary=String(aiItem?.summary||item.title||"Public web intent signal").slice(0,500),reason=String(aiItem?.reason||("Matched terms: "+matched.join(", "))).slice(0,400),dedupe=norm(item.url+"|"+item.title).slice(0,500);
    eligible.push({item,evidence,intent,score,summary,reason,dedupe});
   }
   for(let start=0;start<eligible.length;start+=20){
    const batch=eligible.slice(start,start+20),keys=batch.map(x=>x.dedupe);
    const existingRes=await admin.from("ai_discovery_signals").select("dedupe_key,verification_status").eq("business_id",biz.id).in("dedupe_key",keys);
    if(existingRes.error)throw existingRes.error;
    const existingByKey=new Map((existingRes.data||[]).map((x:any)=>[x.dedupe_key,x.verification_status]));
    const payloads=batch.map(x=>({business_id:biz.id,run_id:runId,source_name:(x.item.domain||"Public search")+" (automatic discovery)",source_url:x.item.url,evidence:(x.summary+" — "+x.reason+" — "+x.evidence).slice(0,2000),intent_type:x.intent,signal_date:new Date().toISOString().slice(0,10),score:x.score,verification_status:existingByKey.get(x.dedupe)||"pending",dedupe_key:x.dedupe}));
    const saved=await admin.from("ai_discovery_signals").upsert(payloads,{onConflict:"business_id,dedupe_key"}).select("dedupe_key");
    if(saved.error)throw saved.error;
    savedCount+=saved.data?.length||0;newCount+=batch.filter(x=>!existingByKey.has(x.dedupe)).length;explicitCount+=batch.filter(x=>x.intent==="explicit").length;questionCount+=batch.filter(x=>x.intent==="question").length;
   }
   const note=provider==="none"?"No approved free discovery source connected; no external search performed.":candidates.length>0?"Search results are raw research. News RSS is excluded from buyer-intent qualification; only direct public buying requests can become potential signals, and none are confirmed leads.":"Free public sources returned no candidates; no leads were fabricated.";
   const report={business_name:biz.name,area,niche:category,queries,provider:provider==="free_multi"?(rssApproved&&ddgApproved?"Google News RSS + DuckDuckGo public search":rssApproved?"Google News RSS (research-only)":ddgApproved?"DuckDuckGo public web search":"Free public search"):"No approved free search provider",candidate_articles:candidates.length,raw_results_saved:candidates.length,verified_leads_created:0,lead_generation_status:(explicitCount+questionCount)>0?"potential_enquiry_signals_found_pending_verification":candidates.length>0?"research_only_no_enquiry_signals":"no_search_results",pending_search_candidates:savedCount,new_candidates:newCount,explicit_intent_candidates:explicitCount,question_candidates:questionCount,ai_classification:ai?"optional_llm_enrichment":"enhanced_free_rules_v6",automatic_content_draft:contentDraftStatus,opportunity_radar_themes:radarSaved.length,news_research_themes:researchRadar.length,marketing_experiment_status:experimentStatus,external_search_status:provider==="none"?"not_connected":rssApproved&&!ddgApproved?"google_news_rss_research_only":ddgApproved&&!rssApproved?"duckduckgo_public_web_search":provider+"-free-sources",source_health:{tavily:tavilySourceStatus,tavily_success:tavilySuccess,tavily_failure:tavilyFailure,serper:serperSourceStatus,serper_success:serperSuccess,serper_failure:serperFailure,bing_news:bingApproved?(bingSuccess>0?"healthy":bingFailure>0?"failed":"not_tested"):"disabled",bing_success:bingSuccess,bing_failure:bingFailure,duckduckgo:ddgSourceStatus,duckduckgo_success:ddgSuccess,duckduckgo_failure:ddgFailure,gdelt:gdeltSourceStatus,gdelt_success:gdeltSuccess,gdelt_failure:gdeltFailure,free_news:rssApproved?(rssSuccess>0?(rssFailure>0?"degraded":"healthy"):rssFailure>0?"failed":"not_connected"):"disabled_terms_review",community:"disabled_terms_review"},duckduckgo_search_status:ddgApproved?(ddgSuccess?"healthy":"failed"):"disabled_terms_review",external_search_errors:providerErrors.slice(0,8),note};
   const now=new Date().toISOString();
   const providerFailed=!approved||all.length===0;
   const runStatus=providerFailed?"failed":"completed";
   const failureNote=providerFailed?"Provider search failed after retry; no results were collected. Job is marked failed for visibility and retry. "+providerErrors.join(" | "):note;
   await admin.from("ai_discovery_runs").update({status:runStatus,completed_at:now,signals_found:newCount,leads_created:0,source_name:provider==="free_multi"?(rssApproved&&ddgApproved?"Google News RSS + DuckDuckGo public search":rssApproved?"Google News RSS research":"Free public web search"):"Scheduled discovery — no free source connected",error_summary:failureNote}).eq("id",runId);
   await admin.from("ai_discovery_jobs").update({status:runStatus,completed_at:now,next_retry_at:providerFailed?new Date(Date.now()+30*60*1000).toISOString():null,error_message:providerFailed?failureNote:null,metadata:{...(job.metadata||{}),report}}).eq("id",job.id);
   reports.push({job_id:job.id,run_id:runId,report,status:runStatus});
  }catch(e){
   const message=e instanceof Error?e.message:String(e),now=new Date().toISOString();
   if(runId)await admin.from("ai_discovery_runs").update({status:"failed",completed_at:now,error_summary:message}).eq("id",runId);
   await admin.from("ai_discovery_jobs").update({status:"failed",completed_at:now,next_retry_at:new Date(Date.now()+Math.min(60,10*(job.attempts||1))*60000).toISOString(),error_message:message}).eq("id",job.id);
   reports.push({job_id:job.id,error:message});
  }
 }));
 return json({success:true,claimed:jobs.length,processed:reports,worker_version:"buyer-intent-engine-v22-news-excluded-from-lead-qualification"});
});