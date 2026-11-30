import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { classify, norm } from "./classifier.js";
import { buildDiscoveryQueries, chooseBusinessCategory, cleanBusinessTerms, rotateDiscoveryQueries } from "./query-builder.js";
import { buildOpportunityRadar, buildMarketingExperiment, weeklyOpportunityFingerprint } from "./growth-intelligence.js";

const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-leadpilot-worker-token","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json = (body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});

const timeoutFetch = async (url:URL,headers:Record<string,string>,ms=6000) => {
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),ms);
  try{return await fetch(url,{headers,signal:controller.signal});}finally{clearTimeout(timer);}
};
const xmlDecode=(s:string)=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#39;/g,"'");
const parseRss=(xml:string,provider:string)=>[...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map(m=>{
 const block=m[1];const field=(tag:string)=>xmlDecode((block.match(new RegExp("<"+tag+"[^>]*>([\\s\\S]*?)<\\/"+tag+">","i"))||[])[1]||"").trim();
 return {title:field("title"),url:field("link"),date:field("pubDate"),description:field("description"),domain:provider};
}).filter(x=>x.title&&x.url);

async function searchGdelt(query:string){
 // Compact query syntax: avoid complex OR/group operators which often time out.
 const compact=query.replace(/[()]/g," ").replace(/\\bOR\\b/gi," ").replace(/\\s+/g," ").trim().slice(0,180);
 const u=new URL("https://api.gdeltproject.org/api/v2/doc/doc");u.searchParams.set("query",compact);u.searchParams.set("mode","ArtList");u.searchParams.set("format","json");u.searchParams.set("maxrecords","8");u.searchParams.set("timespan","3d");u.searchParams.set("sort","DateDesc");
 const r=await timeoutFetch(u,{"Accept":"application/json"},10000);if(!r.ok)throw new Error("GDELT HTTP "+r.status);
 const raw=await r.text();let data:any;try{data=JSON.parse(raw);}catch{throw new Error("GDELT response was not JSON");}
 if(!Array.isArray(data?.articles))throw new Error("GDELT returned no article list");
 return data.articles.map((a:any)=>({title:a.title||"",url:a.url||"",date:a.seendate||"",description:a.description||"",domain:a.domain||"GDELT"})).filter((a:any)=>a.title&&a.url);
}
async function searchRss(query:string,provider:"Google News RSS"|"Bing News RSS"){
 const u=provider==="Google News RSS"?new URL("https://news.google.com/rss/search"):new URL("https://www.bing.com/news/search");
 if(provider==="Google News RSS"){u.searchParams.set("q",query+" when:14d");u.searchParams.set("hl","en-IN");u.searchParams.set("gl","IN");u.searchParams.set("ceid","IN:en");}
 else {u.searchParams.set("q",query);u.searchParams.set("format","rss");u.searchParams.set("setlang","en-IN");}
 const r=await timeoutFetch(u,{"Accept":"application/rss+xml, application/xml, text/xml"});if(!r.ok)throw new Error(provider+" HTTP "+r.status);
 return parseRss(await r.text(),provider);
}
async function searchDuckDuckGo(query:string){
 // Keyless HTML search fallback. Results remain unverified public signals.
 const compact=query.replace(/[()]/g," ").replace(/\bOR\b/gi," ").replace(/\s+/g," ").trim().slice(0,180);
 const u=new URL("https://html.duckduckgo.com/html/");u.searchParams.set("q",compact);
 const r=await timeoutFetch(u,{"Accept":"text/html","User-Agent":"Mozilla/5.0 (compatible; UrbanLeadsResearch/1.0)"},7000);
 if(!r.ok)throw new Error("DuckDuckGo HTTP "+r.status);
 const html=await r.text();
 const decode=(s:string)=>xmlDecode(s.replace(/<[^>]+>/g," ").replace(/&nbsp;/g," ").replace(/\s+/g," ").trim());
 const results=[...html.matchAll(/<a[^>]+class=["'][^"']*result__a[^"']*["'][^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map(m=>{
  let href=m[1];try{const parsed=new URL(href);const redirect=parsed.searchParams.get("uddg");if(redirect)href=redirect;}catch{}
  const block=html.slice(Math.max(0,m.index-900),m.index+m[0].length+1300);
  const snippet=(block.match(/class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|div|span)>/i)||[])[1]||"";
  try{const parsed=new URL(href);if(!["http:","https:"].includes(parsed.protocol))return null;return {title:decode(m[2]),url:parsed.href,date:"",description:decode(snippet),domain:parsed.hostname};}catch{return null;}
 }).filter(x=>x&&x.title&&x.url);
 return results;
}
async function searchCommunityRss(query:string){
 // Reddit public search RSS may surface community posts expressing local needs.
 // Treat these only as unverified public signals; never contact posters automatically.
 const compact=query.replace(/[()]/g," ").replace(/\bOR\b/gi," ").replace(/\s+/g," ").trim().slice(0,180);
 const u=new URL("https://www.reddit.com/search.rss");u.searchParams.set("q",compact);u.searchParams.set("sort","new");u.searchParams.set("limit","10");
 const r=await timeoutFetch(u,{"Accept":"application/atom+xml, application/rss+xml, application/xml, text/xml","User-Agent":"UrbanLeads public-search/1.0"},7000);
 if(!r.ok)throw new Error("Community RSS HTTP "+r.status);
 const xml=await r.text();
 const entries=[...xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi)].map(m=>{
  const block=m[1],field=(tag:string)=>xmlDecode((block.match(new RegExp("<"+tag+"[^>]*>([\\s\\S]*?)</"+tag+">","i"))||[])[1]||"").trim();
  const link=(block.match(/<link[^>]+href=["']([^"']+)["'][^>]*>/i)||[])[1]||"";
  return {title:field("title"),url:link,date:field("published")||field("updated"),description:field("content")||field("summary"),domain:"Reddit public search"};
 }).filter(x=>x.title&&x.url);
 return entries;
}
async function searchBrave(query:string,key:string){
 const u=new URL("https://api.search.brave.com/res/v1/web/search");u.searchParams.set("q",query);u.searchParams.set("count","10");u.searchParams.set("country","IN");u.searchParams.set("search_lang","en");u.searchParams.set("freshness","pw");u.searchParams.set("safesearch","moderate");
 const r=await timeoutFetch(u,{"Accept":"application/json","X-Subscription-Token":key},7000);if(!r.ok)throw new Error("Brave Search HTTP "+r.status);
 const data=await r.json();return (data?.web?.results||[]).map((x:any)=>{try{const u=new URL(x.url);return {title:x.title||"",url:u.href,date:x.age||"",description:x.description||"",domain:u.hostname};}catch{return null;}}).filter((x:any)=>x&&x.title&&x.url);
}
async function aiAnalyze(items:any[],business:any,area:string){
 const key=Deno.env.get("OPENAI_API_KEY"),model=Deno.env.get("OPENAI_MODEL");if(!key||!model||!items.length)return null;
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),8000);
 try{
  const payload=items.slice(0,12).map((x,i)=>({id:i,title:x.title,description:x.description||"",domain:x.domain||"",url:x.url}));
  const response=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},signal:controller.signal,body:JSON.stringify({model,instructions:"Classify public web/news evidence for a local business lead-discovery system. Never infer or invent a person's identity, contact details, purchase, or private data. SEO listicles, rankings, guides and general news are research—not buyer intent. Public search results are not confirmed leads. Return a JSON object with items [{id,relevance_score 0-100,intent_type explicit|question|research,summary,reason}]. Score relevance to the business and area. Only use explicit/question if text genuinely expresses buying/service request, recommendation, price/quote or need. Otherwise research. Ground summaries in supplied evidence.",input:JSON.stringify({business:{name:business.name,type:business.business_type,niche:business.niche,services:business.services},area,results:payload}),max_output_tokens:900})});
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
 const {data:sources}=await admin.from("ai_discovery_sources").select("source_key,enabled,terms_reviewed").in("source_key",["gdelt_free_news_search"]);
 const gdeltSource=(sources||[]).find((x:any)=>x.source_key==="gdelt_free_news_search");
 const gdeltApproved=!!gdeltSource?.enabled&&!!gdeltSource?.terms_reviewed;
 const approved=true; // Google/Bing RSS, DuckDuckGo HTML search and Reddit RSS are keyless sources; GDELT disabled after timeouts.
 const claim=await admin.rpc("claim_leadpilot_discovery_jobs",{p_limit:3});if(claim.error)return json({error:claim.error.message},500);
 const jobs=claim.data||[],reports:any[]=[];
 await Promise.all(jobs.map(async(job:any)=>{
  const started=new Date().toISOString();let runId:string|null=null;
  try{
   const [{data:biz,error:bErr},{data:cfg,error:cErr}]=await Promise.all([
    admin.from("businesses").select("id,name,business_type,niche,description,location,services,audience").eq("id",job.business_id).single(),
    admin.from("ai_discovery_configs").select("*").eq("business_id",job.business_id).eq("status","active").single()
   ]);
   if(bErr||!biz||cErr||!cfg)throw new Error("Business or active discovery configuration missing");
   const run=await admin.from("ai_discovery_runs").insert({business_id:biz.id,config_id:cfg.id,status:"running",started_at:started,source_name:approved?"Scheduled automatic multi-source discovery":"Scheduled internal check"}).select("id").single();
   if(run.error)throw run.error;runId=run.data.id;
   const category=chooseBusinessCategory(biz.niche,biz.business_type,biz.services||[]),area=cfg.area||biz.location||"India";
   const rawTerms=[biz.niche,biz.business_type,...(biz.services||[]),...(cfg.keywords||[])].filter(Boolean).map((t:string)=>String(t).trim().toLowerCase());
   const terms=cleanBusinessTerms(rawTerms);
   const allQueries=buildDiscoveryQueries(category,area,terms);
   // Rotate a small query subset per job attempt: fewer external requests, broader coverage over successive scans.
   const rotationSeed=(Number(job.attempts||0)+Number(String(job.id||"").slice(-2).replace(/\D/g,"")||0)+new Date().getUTCDate())%allQueries.length;
   const queries=rotateDiscoveryQueries(allQueries,rotationSeed,3);
   let all:any[]=[],providerErrors:string[]=[],gdeltSuccess=0,gdeltFailure=0,rssSuccess=0,rssFailure=0,communitySuccess=0,communityFailure=0,duckSuccess=0,duckFailure=0;
   if(approved){
    // GDELT is temporarily disabled after repeated API timeouts. Google/Bing RSS are the free primary sources.
    const rssTasks=queries.flatMap(q=>[searchRss(q,"Google News RSS"),searchRss(q,"Bing News RSS")]);
    const communityTasks=queries.map(q=>searchCommunityRss(q));
    const duckTasks=queries.map(q=>searchDuckDuckGo(q));
    if(braveApproved){try{all.push(...await searchBrave(queries[0],braveKey));braveSuccess++;}catch(e){braveFailure++;providerErrors.push("Brave: "+String(e instanceof Error?e.message:e));}}
    const [rss,community,duck]=await Promise.all([Promise.allSettled(rssTasks),Promise.allSettled(communityTasks),Promise.allSettled(duckTasks)]);
    for(const result of rss){if(result.status==="fulfilled"){rssSuccess++;all.push(...result.value);}else{rssFailure++;providerErrors.push("RSS: "+String(result.reason?.message||result.reason));}}
    for(const result of community){if(result.status==="fulfilled"){communitySuccess++;all.push(...result.value);}else{communityFailure++;providerErrors.push("Community RSS: "+String(result.reason?.message||result.reason));}}
    for(const result of duck){if(result.status==='fulfilled'){duckSuccess++;all.push(...result.value);}else{duckFailure++;providerErrors.push('DuckDuckGo: '+String(result.reason?.message||result.reason));}}
   }
   const unique=new Map<string,any>();
   for(const item of all){try{const u=new URL(item.url);if(!["http:","https:"].includes(u.protocol))continue;const key=u.href;const prev=unique.get(key);if(!prev||String(item.description||"").length>String(prev.description||"").length)unique.set(key,{...item,url:key});}catch{}}
   const candidates=[...unique.values()].slice(0,60);
   const [ai,contentDraftStatus]=await Promise.all([approved?aiAnalyze(candidates,biz,area):Promise.resolve(null),createDailyDraft(admin,biz,area,category,candidates)]);
   // Opportunity Radar: cluster buyer-intent evidence, persist grounded research themes, and create one owner-review experiment draft/day.
   const radarInput=candidates.map(item=>{const evidence=(item.title+" — "+(item.description||"")+" — "+item.domain+" — "+item.date).slice(0,2000);const h=classify(evidence,terms,area,item.date,true);return {title:item.title,description:item.description||"",url:item.url,domain:item.domain,intent:h.intent,matchedTerms:h.matched,areaMatch:h.areaMatch,fresh:h.fresh};});
   const radar=buildOpportunityRadar(radarInput,category,area);
   const radarSaved:any[]=[];

   for(const opp of radar){
    const fingerprint=weeklyOpportunityFingerprint(biz.id,opp.theme);
    const saveOpp=await admin.rpc("upsert_leadpilot_growth_opportunity",{p_business_id:biz.id,p_run_id:runId,p_fingerprint:fingerprint,p_theme:opp.theme,p_title:opp.title,p_summary:opp.summary,p_quality_score:opp.quality_score,p_signal_count:opp.signal_count,p_evidence_urls:opp.evidence_urls,p_recommended_action:opp.recommended_action});
    if(!saveOpp.error&&saveOpp.data){radarSaved.push({...opp,id:saveOpp.data});}
   }
   const experimentStatus=radarSaved.length?await createGrowthExperiment(admin,biz,area,category,radarSaved[0]):"no-qualified-opportunity";

   const freeSourceStatus=rssSuccess>0?(rssFailure>0?"degraded":"healthy"):"failed";
   const communitySourceStatus=communitySuccess>0?(communityFailure>0?"degraded":"healthy"):"failed";
   const duckSourceStatus=duckSuccess>0?(duckFailure>0?'degraded':'healthy'):'failed';
   await saveSourceHealth(admin,biz.id,"gdelt_free_news_search","disabled","GDELT temporarily disabled after repeated timeouts; free RSS primary. RSS "+rssSuccess+"/"+(rssSuccess+rssFailure)+" successful; "+providerErrors.slice(0,5).join(" | "));
   await saveSourceHealth(admin,biz.id,"free_news_rss",freeSourceStatus,"Google/Bing RSS "+rssSuccess+"/"+(rssSuccess+rssFailure)+" successful; "+providerErrors.slice(0,5).join(" | "));
   await saveSourceHealth(admin,biz.id,"public_community_rss",communitySourceStatus,"Reddit public search RSS "+communitySuccess+"/"+(communitySuccess+communityFailure)+" successful; posts are unverified; no automated outreach. "+providerErrors.filter(x=>x.startsWith("Community RSS:")).slice(0,3).join(" | "));
   await saveSourceHealth(admin,biz.id,'duckduckgo_public_search',duckSourceStatus,'DuckDuckGo public search '+duckSuccess+'/'+(duckSuccess+duckFailure)+' successful; '+providerErrors.filter(x=>x.startsWith('DuckDuckGo:')).slice(0,3).join(' | '));
   
   let savedCount=0,explicitCount=0,questionCount=0,newCount=0;
   // Prepare eligible records, then duplicate-check and write in batches instead of serial DB round-trips.
   const eligible:any[]=[];
   for(let i=0;i<candidates.length;i++){
    const item=candidates[i],evidence=(item.title+" — "+(item.description||"")+" — "+item.domain+" — "+item.date).slice(0,2000),heur=classify(evidence,terms,area,item.date,true),aiItem=ai?.find((x:any)=>Number(x.id)===i);
    const intent=heur.intent,heuristicScore=Math.round(Math.max(0,Math.min(100,heur.score))),matched=heur.matched;
    // AI enrichment is conservative: it may lower a heuristic score, never promote a weak signal.
    const aiRelevance=Number(aiItem?.relevance_score);
    const score=Number.isFinite(aiRelevance)?Math.min(heuristicScore,Math.max(0,Math.min(100,Math.round(aiRelevance)))):heuristicScore;
    if((intent!=="explicit"&&intent!=="question")||score<70||matched.length===0||!heur.fresh||!heur.areaMatch)continue;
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
   const now=new Date().toISOString();
   const note="Scheduled discovery completed using Google/Bing News RSS, DuckDuckGo public search, Reddit public search RSS and Growth Engine v10 with 18 rotating intent lanes. Community posts are public, unverified signals; no automated outreach. AI enrichment is conservative and cannot promote research/noise into buyer intent. Public signals are not confirmed buyers.";
   const report={business_name:biz.name,area,niche:category,queries,provider:"Google News RSS + Bing News RSS + DuckDuckGo public search + Reddit public search RSS",candidate_articles:candidates.length,pending_search_candidates:savedCount,new_candidates:newCount,explicit_intent_candidates:explicitCount,question_candidates:questionCount,ai_classification:ai?"optional_llm_enrichment":"enhanced_free_rules_v6",automatic_content_draft:contentDraftStatus,opportunity_radar_themes:radarSaved.length,marketing_experiment_status:experimentStatus,external_search_status:approved?"connected":"source_disabled",source_health:{free_news:freeSourceStatus,community:communitySourceStatus,duckduckgo:duckSourceStatus,gdelt:"disabled_timeout",rss_success:rssSuccess,rss_failure:rssFailure,community_success:communitySuccess,community_failure:communityFailure,duck_success:duckSuccess,duck_failure:duckFailure},duckduckgo_search_status:duckSourceStatus,external_search_errors:providerErrors.slice(0,8),note};
   await admin.from("ai_discovery_runs").update({status:"completed",completed_at:now,signals_found:newCount,leads_created:0,source_name:"Automatic multi-source discovery",error_summary:note}).eq("id",runId);
   await admin.from("ai_discovery_jobs").update({status:"completed",completed_at:now,next_retry_at:null,error_message:null,metadata:{...(job.metadata||{}),report}}).eq("id",job.id);
   reports.push({job_id:job.id,run_id:runId,report});
  }catch(e){
   const message=e instanceof Error?e.message:String(e),now=new Date().toISOString();
   if(runId)await admin.from("ai_discovery_runs").update({status:"failed",completed_at:now,error_summary:message}).eq("id",runId);
   await admin.from("ai_discovery_jobs").update({status:"failed",completed_at:now,next_retry_at:new Date(Date.now()+Math.min(60,10*(job.attempts||1))*60000).toISOString(),error_message:message}).eq("id",job.id);
   reports.push({job_id:job.id,error:message});
  }
 }));
 return json({success:true,claimed:jobs.length,processed:reports,worker_version:"automatic-growth-intelligence-v10"});
});