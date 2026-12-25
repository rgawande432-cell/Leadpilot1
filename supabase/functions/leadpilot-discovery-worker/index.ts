import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { classify, norm } from "./classifier.js";
import { buildDiscoveryQueries, buildBlueskyPostQueries, buildBroadBlueskyPostQueries, buildPublicPostQueries, buildTargetedPublicPostQueries, queryCoversTargetArea, rotateLocationCoverageQueries, chooseBusinessCategory, cleanBusinessTerms, expandBuyerTerms, rotateDiscoveryQueries, selectBalancedPublicPostSearchQueries } from "./query-builder.js";
import { buildOpportunityRadar, buildMarketingExperiment, weeklyOpportunityFingerprint } from "./growth-intelligence.js";
import { isSourceCoolingDown, shouldPersistSourceRunStatus } from "./source-health-policy.js";
import { evaluateProviderContentHealth } from "./provider-content-health-policy.js";
import { summarizeProviderCandidateYield, summarizeProviderQueryYield } from "./provider-query-yield-policy.js";
import { isPublicCustomerPostUrl, publicPostDedupeKey } from "./public-customer-post-policy.js";
import { isSafeRawSearchUrl } from "./raw-search-policy.js";
import { qualificationRejectionReasons } from "./qualification-diagnostics.js";
import { calculateLeadPriorityScore } from "./lead-priority-score.js";
import { summarizeSourceDates } from "./source-date-diagnostics.js";
import { deduplicatePublicPostCandidates, selectBalancedPublicPostCandidates } from "./candidate-dedupe-policy.js";
import { searchSearxngCustomerPosts } from "./searxng-adapter.js";
import { parseIndianServiceAreas, matchSourceLocationEvidence } from "./location-evidence-policy.js";
import { evaluateDiscoveryRetry } from "./discovery-retry-policy.js";
import { detectExplicitContactEvidence } from "./contact-evidence-policy.js";
import { evaluateDiscoveryProviderReadiness } from "./discovery-provider-readiness-policy.js";
import { toSignalDate } from "./signal-date-policy.js";
import { resolveSourcePublicationDate } from "./source-publication-date-policy.js";
import { selectSafeDiscoveryJobBatch, buildRejectedClaimReleasePatch } from "./discovery-job-batch-policy.js";
import { buildCompletedDiscoveryQueuePatch, buildDiscoveryRetryQueuePatch } from "./discovery-retry-queue-patch.js";
import { buildDiscoveryRunObservability } from "./discovery-run-observability-policy.js";
import { sanitizeProviderDiagnostics } from "./provider-diagnostics-policy.js";
import { buildAdditionalBuyerQueries } from "./additional-buyer-query-policy.js";
import { buildBlueskyRecallQueries } from "./bluesky-recall-query-policy.js";
import { filterOpportunityRadarEvidence } from "./opportunity-radar-evidence-policy.js";
import { evaluateB2CDiscoveryEligibility } from "./discovery-b2c-eligibility-policy.js";
import { verifyDiscoveryJobQueueWrite } from "./discovery-job-queue-write-policy.js";
import { verifyDiscoveryRunWrite } from "./discovery-run-write-policy.js";
import { buildStaleRecoveryFailure } from "./stale-recovery-failure-policy.js";
import { safeFailureSummary } from "./safe-failure-summary-policy.js";

const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type, x-leadpilot-worker-token","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json = (body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});

async function searchTavilyCustomerPosts(query:string){
 const key=Deno.env.get("TAVILY_API_KEY");if(!key)throw new Error("TAVILY_API_KEY missing");
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{
  const response=await fetch("https://api.tavily.com/search",{method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json","Accept":"application/json"},signal:controller.signal,body:JSON.stringify({query:query.slice(0,300),search_depth:"basic",topic:"general",max_results:8,include_answer:false,include_raw_content:false})});
  if(!response.ok)throw new Error("Tavily HTTP "+response.status);
  const data=await response.json();if(!Array.isArray(data?.results))throw new Error("Tavily response missing results");
  return data.results.map((x:any)=>({title:x.title||"",url:x.url||"",date:x.published_date||"",description:x.content||"",domain:(()=>{try{return new URL(x.url).hostname}catch{return "Tavily"}})(),provider:"tavily_search",query})).filter((x:any)=>x.title&&x.url);
 }finally{clearTimeout(timer);}
}

async function searchBlueskyCustomerPosts(query:string){
 const hosts=["https://public.api.bsky.app","https://api.bsky.app"],errors:string[]=[];
 for(const host of hosts){
  const endpoint=new URL(host+"/xrpc/app.bsky.feed.searchPosts");
  endpoint.searchParams.set("q",query.slice(0,300));endpoint.searchParams.set("limit","25");endpoint.searchParams.set("sort","latest");
  endpoint.searchParams.set("since",new Date(Date.now()-30*24*60*60*1000).toISOString());
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
  try{
   const response=await fetch(endpoint.toString(),{method:"GET",headers:{"Accept":"application/json","User-Agent":"UrbanLeadsAI/1.0 (+https://urbanbuying.com)","Origin":"https://bsky.app","Referer":"https://bsky.app/"},signal:controller.signal});
   if(!response.ok){const detail=(await response.text()).slice(0,160);errors.push(host+" HTTP "+response.status+" "+detail);continue;}
   const data=await response.json();if(!Array.isArray(data?.posts)){errors.push(host+" invalid search response");continue;}
   return data.posts.map((post:any)=>{
    const text=String(post?.record?.text||"").trim(),handle=String(post?.author?.handle||"").trim(),uri=String(post?.uri||""),rkey=uri.split("/").pop();
    if(!text||!handle||!rkey)return null;
    return {title:text.slice(0,300),url:"https://bsky.app/profile/"+encodeURIComponent(handle)+"/post/"+encodeURIComponent(rkey),date:post.record?.createdAt||"",description:text,authorHandle:handle,domain:"bsky.app",provider:"bluesky_public_search",query};
   }).filter((x:any)=>!!x);
  }catch(e){errors.push(host+" "+String((e as any)?.message||e));}
  finally{clearTimeout(timer);}
 }
 throw new Error(errors.join(" | ").slice(0,700));
}


async function enrichBlueskyAuthorProfiles(items:any[]){
 const handles=[...new Set(items.filter((item:any)=>item.provider==="bluesky_public_search").map((item:any)=>String(item.authorHandle||"").trim()).filter(Boolean))].slice(0,25);
 if(!handles.length)return;
 for(const host of ["https://public.api.bsky.app","https://api.bsky.app"]){
  const endpoint=new URL(host+"/xrpc/app.bsky.actor.getProfiles");
  for(const handle of handles)endpoint.searchParams.append("actors",handle);
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6000);
  try{
   const response=await fetch(endpoint.toString(),{method:"GET",headers:{"Accept":"application/json","User-Agent":"UrbanLeadsAI/1.0 (+https://urbanbuying.com)"},signal:controller.signal});
   if(!response.ok)continue;
   const data=await response.json();if(!Array.isArray(data?.profiles))continue;
   const descriptions=new Map(data.profiles.map((profile:any)=>[String(profile?.handle||"").toLowerCase(),String(profile?.description||"").slice(0,500)]));
   for(const item of items){const description=descriptions.get(String(item.authorHandle||"").toLowerCase());if(description)item.authorProfileDescription=description;}
   return;
  }catch{}finally{clearTimeout(timer);}
 }
}

async function aiAnalyze(items:any[],business:any,area:string){
 const key=Deno.env.get("OPENAI_API_KEY"),model=Deno.env.get("OPENAI_MODEL");if(!key||!model||!items.length)return null;
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),8000);
 try{
  const payload=items.slice(0,12).map((x,i)=>({id:i,title:x.title,description:x.description||"",domain:x.domain||"",url:x.url}));
  const response=await fetch("https://api.openai.com/v1/responses",{method:"POST",headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},signal:controller.signal,body:JSON.stringify({model,instructions:"Classify public social/community posts for a local business. A qualifying candidate must be an individual consumer or household speaking in their own voice about a personal purchase or service need: asking to buy a product, hire a local service provider for personal or household use, request a consumer quotation, compare a personal budget, or get a recommendation. Exclude business procurement, wholesale or bulk purchasing, RFQs, purchase orders, supplier/vendor/manufacturer/distributor sourcing, stockist requests, and commercial resale requirements. Exclude news, articles, blogs, directories, product pages, shopping guides, business promotions, seller advertisements, businesses promoting themselves as suppliers/vendors/manufacturers, subcontractor or labour recruitment, tenders, job hiring, and general research. Do not infer a person, phone, email, purchase, or consent. Never classify a seller promoting their own business as a buyer. Return JSON items [{id,relevance_score 0-100,intent_type explicit|question|research,summary,reason}]. A public post is only a potential buyer signal, never a confirmed enquiry or verified lead. Ground every judgement in the supplied post text.",input:JSON.stringify({business:{name:business.name,type:business.business_type,niche:business.niche,services:business.services},area,results:payload}),max_output_tokens:900})});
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
 if(!content){const rawService=(biz.services||[]).find((x:any)=>String(x||"").trim())||biz.niche||biz.business_type||"our services";const service=/^[\x00-\x7F]*$/.test(String(rawService))?String(rawService):"our services";content="Local tip\n\nIf you are considering "+service+" in "+area+", clarify your needs, preferences and budget before choosing an option.\n\nContact "+(biz.name||"our business")+" to submit a genuine enquiry. Confirm all details and availability directly."; }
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
 // Recover abandoned claims in a bounded, identity-preserving pass before claiming new work.
 const staleRecoveryResult=await admin.rpc("recover_stale_leadpilot_discovery_jobs",{p_stale_minutes:10,p_limit:200});
 if(staleRecoveryResult.error){const failure=buildStaleRecoveryFailure(staleRecoveryResult.error);console.error("Stale discovery recovery dependency failed",failure.code);return json(failure,500);}
 const staleRecovery=staleRecoveryResult.data||{requeued:0,terminal_failed:0};
 // Authenticate the worker before retrieving any provider credential from Vault.
 const {data:searxngApiKey,error:searxngKeyError}=await admin.rpc("get_urbanleads_searxng_api_key");
 const {data:sources}=await admin.from("ai_discovery_sources").select("source_key,enabled,terms_reviewed").in("source_key",["searxng_self_hosted","bluesky_public_search"]);
 const searxngSource=(sources||[]).find((x:any)=>x.source_key==="searxng_self_hosted");
 const searxngEndpoint=Deno.env.get("SEARXNG_SEARCH_URL")||"https://urbanleads-searxng-gateway-ww4n.onrender.com/search";
 const blueskySource=(sources||[]).find((x:any)=>x.source_key==="bluesky_public_search");
 const readiness=evaluateDiscoveryProviderReadiness({searxng:{enabled:searxngSource?.enabled===true,termsReviewed:searxngSource?.terms_reviewed===true,vaultError:!!searxngKeyError,apiKey:searxngApiKey,endpoint:searxngEndpoint},bluesky:{enabled:blueskySource?.enabled===true,termsReviewed:blueskySource?.terms_reviewed===true}});
 const searxngApproved=readiness.searxng.ready;
 // Paid Tavily search is intentionally excluded from the free-first discovery engine.
 const tavilyApproved=false;
 const blueskyApproved=readiness.bluesky.ready;
 const provider: string=searxngApproved?"searxng_customer_posts":blueskyApproved?"bluesky_customer_posts":"none";
 const approved=searxngApproved||blueskyApproved;
 const claim=await admin.rpc("claim_leadpilot_discovery_jobs",{p_limit:3});if(claim.error)return json({error:claim.error.message},500);
 const batchSelection=selectSafeDiscoveryJobBatch(claim.data,{limit:3});
 const jobs=batchSelection.jobs,reports:any[]=[];
 const rejectedClaimedJobs=Array.isArray(claim.data)?claim.data.filter((job:any)=>batchSelection.rejected.some((item:any)=>item.jobId===job?.id)):[]; 
 const rejectedReleaseErrors:string[]=[];
 await Promise.all(rejectedClaimedJobs.map(async(job:any)=>{
  const rejection=batchSelection.rejected.find((item:any)=>item.jobId===job?.id);
  const release=buildRejectedClaimReleasePatch(job,rejection?.reason);
  const result=await admin.from("ai_discovery_jobs").update(release).eq("id",job.id).eq("status","running");
  if(result.error)rejectedReleaseErrors.push(String(result.error.message||"claim release failed").slice(0,180));
 }));
 if(rejectedReleaseErrors.length)return json({error:"claimed_job_release_failed",count:rejectedReleaseErrors.length},500);
 await Promise.all(jobs.map(async(job:any)=>{
  const started=new Date().toISOString();let runId:string|null=null;
  try{
   const [businessResult,configResult]=await Promise.all([
    admin.from("businesses").select("id,name,business_type,niche,description,location,services,audience").eq("id",job.business_id).single(),
    admin.from("ai_discovery_configs").select("*").eq("business_id",job.business_id).eq("status","active").single()
   ]);
   const {data:biz,error:bErr}=businessResult;
   const {data:cfg,error:cErr}=configResult;
   // Preserve the failing lookup and its machine-readable Postgres/PostgREST code.
   // Never include request headers, credentials, or raw provider payloads in diagnostics.
   if(bErr){
    const failure=new Error("business_lookup_failed: "+String(bErr.message||"database lookup error").slice(0,240));
    (failure as any).stage="business_lookup";(failure as any).errorCode=String(bErr.code||"").slice(0,8);throw failure;
   }
   if(!biz){
    const failure=new Error("business_not_found");(failure as any).stage="business_lookup";(failure as any).permanent=true;throw failure;
   }
   if(cErr){
    const failure=new Error("active_config_lookup_failed: "+String(cErr.message||"database lookup error").slice(0,240));
    (failure as any).stage="active_config_lookup";(failure as any).errorCode=String(cErr.code||"").slice(0,8);throw failure;
   }
   if(!cfg){
    const failure=new Error("active_discovery_config_not_found");(failure as any).stage="active_config_lookup";(failure as any).permanent=true;throw failure;
   }
   const category=chooseBusinessCategory(biz.niche,biz.business_type,[...(biz.services||[]),...(cfg.keywords||[])],biz.description||"");
   const eligibility=evaluateB2CDiscoveryEligibility({business:biz,category});
   if(!eligibility.eligible){
    // This worker is for consumer purchase intent, not B2B agency prospecting.
    // Complete the queue item as an explicit policy skip; do not search or retry it.
    const skippedAt=new Date().toISOString();
    const queuePatch=buildCompletedDiscoveryQueuePatch(skippedAt);
    const report={business_name:biz.name,category:eligibility.category,lead_generation_status:"excluded_b2b_business_category",skip_reason:eligibility.reason,provider_queries:[],provider_results_returned:0,verified_leads_created:0,creates_crm_lead:false};
    const skipped=await admin.from("ai_discovery_jobs").update({...queuePatch.update,metadata:{...(job.metadata||{}),report,skip_reason:eligibility.reason}}).eq("id",job.id).select("id,status").maybeSingle();
    const skipWrite=verifyDiscoveryJobQueueWrite(skipped,"completed");
    if(!skipWrite.ok){const failure=new Error("discovery_job_queue_update_unverified:"+skipWrite.reason);(failure as any).stage="job_queue_update";throw failure;}
    reports.push({job_id:job.id,status:"skipped",reason:eligibility.reason,category:eligibility.category});
    return;
   }
   const run=await admin.from("ai_discovery_runs").insert({business_id:biz.id,config_id:cfg.id,status:"running",started_at:started,source_name:searxngApproved&&blueskyApproved?"SearXNG + Bluesky public customer-post discovery":provider==="searxng_customer_posts"?"SearXNG public customer-post discovery":provider==="tavily_customer_posts"?"Tavily public customer-post discovery":provider==="bluesky_customer_posts"?"Bluesky public customer-post discovery":"Scheduled scan — approved customer-post search not connected"}).select("id").single();
   if(run.error)throw run.error;runId=run.data.id;
   const area=cfg.area||biz.location||"India";
   const configuredServiceAreas=parseIndianServiceAreas(cfg.area||biz.location||"");
   const rawTerms=[biz.niche,biz.business_type,...(biz.services||[]),...(cfg.keywords||[])].filter(Boolean).map((t:string)=>String(t).trim().toLowerCase());
   const terms=expandBuyerTerms(category,cleanBusinessTerms(rawTerms),biz.services||[]);
   const allQueries=buildDiscoveryQueries(category,area,terms,{description:biz.description||"",audience:biz.audience||"",priceRanges:cfg.price_ranges||[],budget:cfg.budget||"",price:cfg.price||""});
   // Rotate a small query subset per job attempt: fewer external requests, broader coverage over successive scans.
   const rotationSeed=(Number(job.attempts||0)+Number(String(job.id||"").slice(-2).replace(/\D/g,"")||0)+new Date().getUTCDate())%allQueries.length;
   const queries=rotateDiscoveryQueries(allQueries,rotationSeed,6);
   let all:any[]=[],blueskyResults:any[]=[],providerErrors:string[]=[],searxngQueries:string[]=[],blueskyQueries:string[]=[],queryDiagnostics:any[]=[],searxngStats:any={rawResultCount:0,allowedPostUrlCount:0,rejectedNonPostUrlCount:0,missingTitleCount:0},searxngSuccess=0,searxngFailure=0,tavilySuccess=0,tavilyFailure=0,blueskySuccess=0,blueskyFailure=0;
    let searxngCooldown=false,tavilyCooldown=false,blueskyCooldown=false,quotaDeferred=false,quotaDeferredReason="";
    if(searxngApproved){
     const healthRes=await admin.from("ai_discovery_source_health").select("source_key,status,consecutive_failures,last_checked_at").eq("business_id",biz.id).eq("source_key","searxng_self_hosted").maybeSingle();
     searxngCooldown=isSourceCoolingDown(healthRes.data);
     if(searxngCooldown){queryDiagnostics.push({provider:"searxng_self_hosted",status:"cooldown",returned:0});}else{
      const targetedQueries=[...buildTargetedPublicPostQueries(category,area,terms,biz.services||[]),...buildAdditionalBuyerQueries(category,area,"web")];const balancedHostQueries=selectBalancedPublicPostSearchQueries(targetedQueries,rotationSeed,4);searxngQueries=balancedHostQueries.slice(0,4);if(!searxngQueries.length)searxngQueries=rotateLocationCoverageQueries(targetedQueries,area,rotationSeed,4);
      for(const [queryIndex,query] of searxngQueries.entries()){try{const results=await searchSearxngCustomerPosts(query,searxngEndpoint,searxngApiKey,fetch,searxngStats);all.push(...results);searxngSuccess++;const queryYield=summarizeProviderQueryYield(results,(item:any)=>classify((item.title+" — "+(item.description||"")+" — "+(item.domain||"")+" — "+(item.date||"")).slice(0,2000),terms,area,item.date,false),isPublicCustomerPostUrl);queryDiagnostics.push({provider:"searxng_self_hosted",query_index:queryIndex,query,returned:results.length,...queryYield,status:"success"});}catch(e){searxngFailure++;const message=String((e as any)?.message||e);queryDiagnostics.push({provider:"searxng_self_hosted",query,returned:0,status:"failed",error:message.slice(0,240)});providerErrors.push("searxng_self_hosted: "+message);}}
     }
    }else{queryDiagnostics.push({provider:"searxng_self_hosted",status:"skipped",returned:0});}
    if(provider==="tavily_customer_posts"){
     const healthRes=await admin.from("ai_discovery_source_health").select("source_key,status,consecutive_failures,last_checked_at").eq("business_id",biz.id).eq("source_key","tavily_search").maybeSingle();
     tavilyCooldown=isSourceCoolingDown(healthRes.data);
     const globalHealth=await admin.from("ai_discovery_source_health").select("last_success_at").eq("source_key","tavily_search").not("last_success_at","is",null).order("last_success_at",{ascending:false}).limit(1).maybeSingle();
     const lastGlobalSuccess=globalHealth.data?.last_success_at?Date.parse(globalHealth.data.last_success_at):0;
     quotaDeferred=!!globalHealth.error||(!!lastGlobalSuccess&&Date.now()-lastGlobalSuccess<60*60*1000);
     if(globalHealth.error)quotaDeferredReason="Shared free-tier usage check unavailable; search paused to protect quota.";else if(quotaDeferred)quotaDeferredReason="Shared free-tier hourly limit reached; no search credits spent this run.";
     if(tavilyApproved&&!tavilyCooldown&&!quotaDeferred){const platformQuery="(site:facebook.com/groups/ OR site:linkedin.com/posts/ OR site:x.com/ OR site:instagram.com/p/ OR site:quora.com/) ";try{const results=await searchTavilyCustomerPosts(platformQuery+queries[0]);all.push(...results);tavilySuccess++;const queryYield=summarizeProviderQueryYield(results,(item:any)=>classify((item.title+" — "+(item.description||"")+" — "+(item.domain||"")+" — "+(item.date||"")).slice(0,2000),terms,area,item.date,false),isPublicCustomerPostUrl);queryDiagnostics.push({provider:"tavily_search",query_index:0,query:queries[0],returned:results.length,...queryYield,status:"success"});}catch(e){tavilyFailure++;const message=String((e as any)?.message||e);queryDiagnostics.push({provider:"tavily_search",query:queries[0],returned:0,status:"failed",error:message.slice(0,240)});providerErrors.push("tavily_search: "+message);}}else{queryDiagnostics.push({provider:"tavily_search",status:tavilyCooldown?"cooldown":"skipped",returned:0});}
    }
    if(blueskyApproved){
     const healthRes=await admin.from("ai_discovery_source_health").select("source_key,status,consecutive_failures,last_checked_at").eq("business_id",biz.id).eq("source_key","bluesky_public_search").maybeSingle();
     blueskyCooldown=isSourceCoolingDown(healthRes.data);
     if(blueskyCooldown){queryDiagnostics.push({provider:"bluesky_public_search",status:"cooldown",returned:0});}else{
      blueskyQueries=rotateLocationCoverageQueries([...buildBlueskyPostQueries(category,area,terms,biz.services||[]),...buildAdditionalBuyerQueries(category,area,"bluesky"),...buildBlueskyRecallQueries(category,terms,biz.services||[]).flatMap(query=>String(area||"India").split(/[;|]/).map(target=>String(target||"").split(",")[0].trim()+" "+query))],area,rotationSeed,6);
      for(const [queryIndex,query] of blueskyQueries.entries()){try{const results=await searchBlueskyCustomerPosts(query);all.push(...results);blueskyResults.push(...results);blueskySuccess++;const queryYield=summarizeProviderQueryYield(results,(item:any)=>classify((item.title+" — "+(item.description||"")+" — "+(item.domain||"")+" — "+(item.date||"")).slice(0,2000),terms,area,item.date,false),isPublicCustomerPostUrl);queryDiagnostics.push({provider:"bluesky_public_search",query_index:queryIndex,query,returned:results.length,...queryYield,status:"success"});}catch(e){blueskyFailure++;const message=String((e as any)?.message||e);queryDiagnostics.push({provider:"bluesky_public_search",query,returned:0,status:"failed",error:message.slice(0,240)});providerErrors.push("bluesky_public_search: "+message);}}
      // Retry once with category-specific buyer phrases but without a locality token.
      // The downstream location-evidence policy still enforces the configured service area.
      if(blueskySuccess===blueskyQueries.length&&blueskyResults.length===0){
       const broadQueries=buildBroadBlueskyPostQueries(category,terms,biz.services||[],rotationSeed,3);
       for(const query of broadQueries){
        const queryIndex=blueskyQueries.length;
        blueskyQueries.push(query);
        try{const results=await searchBlueskyCustomerPosts(query);all.push(...results);blueskyResults.push(...results);blueskySuccess++;const queryYield=summarizeProviderQueryYield(results,(item:any)=>classify((item.title+" — "+(item.description||"")+" — "+(item.domain||"")+" — "+(item.date||"")).slice(0,2000),terms,area,item.date,false),isPublicCustomerPostUrl);queryDiagnostics.push({provider:"bluesky_public_search",query_index:queryIndex,query,returned:results.length,...queryYield,status:"success",query_mode:"broad_recall_fallback"});}
        catch(e){blueskyFailure++;const message=String((e as any)?.message||e);queryDiagnostics.push({provider:"bluesky_public_search",query,returned:0,status:"failed",query_mode:"broad_recall_fallback",error:message.slice(0,240)});providerErrors.push("bluesky_public_search: "+message);}
       }
      }
     }
    }else{queryDiagnostics.push({provider:"bluesky_public_search",status:"skipped",returned:0});}
    const providerQueryCount=searxngQueries.length+blueskyQueries.length+(provider==="tavily_customer_posts"&&tavilyApproved&&!tavilyCooldown&&!quotaDeferred?1:0);
    const noQueriesGenerated=providerQueryCount===0&&!quotaDeferred&&!searxngCooldown&&!tavilyCooldown&&!blueskyCooldown&&provider!=="none";
    // A successful search with zero qualifying posts is a completed zero-result run, not a provider failure.
    // Save every safe, in-scope public web result to Raw Searches as research only.
   // These rows are not buyer signals; only the strict public-post policy below can
   // promote a result into the customer-post candidate pipeline.
   const sourceDateDiagnostics = summarizeSourceDates(all);
   const rawUnique=new Map<string,any>();
   const validRawPublicationDate=(value:any)=>resolveSourcePublicationDate(value);
   for(const item of all){try{const u=new URL(item.url);if(!isSafeRawSearchUrl(u.href))continue;const rawHost=u.hostname.toLowerCase();const host=rawHost.startsWith("www.")?rawHost.slice(4):rawHost;if(host==="facebook.com"||host.endsWith(".facebook.com")||host==="instagram.com"||host.endsWith(".instagram.com"))continue;const prior=rawUnique.get(u.href);if(!prior){rawUnique.set(u.href,{...item,url:u.href});continue;}const itemWins=String(item.description||"").length>String(prior.description||"").length;const winner=itemWins?item:prior;const other=itemWins?prior:item;const date=validRawPublicationDate(winner)||validRawPublicationDate(other);rawUnique.set(u.href,{...winner,url:u.href,...(date?{date}:{})});}catch{}}
   const rawRows=[...rawUnique.values()].slice(0,100).map((item:any)=>({business_id:biz.id,job_id:job.id,run_id:runId,provider:String(item.provider||provider),query:String(item.query||queries[0]||"").slice(0,450),title:String(item.title||item.description||item.domain||"Untitled search result").slice(0,500),url:item.url,snippet:String(item.description||"").slice(0,4000),domain:String(item.domain||"").slice(0,250),published_at:validRawPublicationDate(item).slice(0,100),classification:"research_unqualified"}));
   let rawSearchSaved=0;
   if(rawRows.length){const rawSave=await admin.from("ai_discovery_search_results").upsert(rawRows,{onConflict:"business_id,url,job_id"});if(rawSave.error)providerErrors.push("raw search save failed: "+rawSave.error.message);else rawSearchSaved=rawRows.length;}
   const candidateDedupe=deduplicatePublicPostCandidates(all);
   // Fairly allocate the bounded enrichment budget across approved providers;
   // provider response order must not determine which source reaches qualification.
   const candidateSelection=selectBalancedPublicPostCandidates(candidateDedupe.items,60);
   const candidates=candidateSelection.items;
   const candidateSourceProvenance=candidateDedupe.items.reduce((acc:Record<string,number>,item:any)=>{
    const sources=[...new Set(Array.isArray(item.provider_sources)?item.provider_sources:[item.provider||"unknown"])];
    for(const source of sources){const key=/^[a-z0-9_]{2,64}$/i.test(String(source||""))?String(source):"unknown";acc[key]=(acc[key]||0)+1;}
    return acc;
   },{});
   // Keep author bios separate from post text so they cannot add buyer-intent evidence.
   await enrichBlueskyAuthorProfiles(candidates);
   // Separate provider transport success from useful, fresh customer-post yield.
   // Source health must measure every deduplicated approved post, not only the
   // bounded 60-item AI/enrichment sample. Otherwise the cap biases health data.
   const providerYieldBySource=summarizeProviderCandidateYield({
    items:candidateDedupe.items,
    rawResultCounts:{
     searxng_self_hosted:Number(searxngStats.rawResultCount||0),
     bluesky_public_search:all.filter((item:any)=>item.provider==="bluesky_public_search").length,
     tavily_search:all.filter((item:any)=>item.provider==="tavily_search").length,
    },
    classifyCandidate:(item:any)=>classify((item.title+" — "+(item.description||"")+" — "+(item.domain||"")+" — "+(item.date||"")).slice(0,2000),terms,area,item.date,false),
   });
   const providerYieldStats=(providerKey:string)=>providerYieldBySource[providerKey]||{rawResultCount:0,publicPostCount:0,freshPublicPostCount:0,qualifiedBuyerPostCount:0,localityMatchedQualifiedPostCount:0};
   const searxngYieldStats=providerYieldStats("searxng_self_hosted");
   const blueskyYieldStats=providerYieldStats("bluesky_public_search");
   const tavilyYieldStats=providerYieldStats("tavily_search");
   // Persist only public social/community post candidates separately from qualified buyer signals.
   if(candidates.length){const researchRows=candidates.map((item:any)=>({business_id:biz.id,job_id:job.id,run_id:runId,provider:String(item.provider||provider),query:String(item.query||queries[0]||""),title:String(item.title||"").slice(0,500),url:item.url,snippet:String(item.description||"").slice(0,4000),domain:String(item.domain||"").slice(0,250),published_at:validRawPublicationDate(item).slice(0,100),classification:"research_unqualified"}));
    const storedResearch=await admin.from("ai_discovery_search_results").upsert(researchRows,{onConflict:"business_id,url,job_id"});
    if(storedResearch.error)providerErrors.push("raw research save failed: "+storedResearch.error.message);
   }
   const [ai,contentDraftStatus]=await Promise.all([approved?aiAnalyze(candidates,biz,area):Promise.resolve(null),createDailyDraft(admin,biz,area,category,candidates)]);
   // Opportunity Radar: cluster buyer-intent evidence, persist grounded research themes, and create one owner-review experiment draft/day.
   const radarCandidates=filterOpportunityRadarEvidence(candidates,configuredServiceAreas);
   const radarInput=radarCandidates.map(item=>{const evidence=(item.title+" — "+(item.description||"")+" — "+item.domain+" — "+item.date).slice(0,2000);const h=classify(evidence,terms,area,item.date,false);return {title:item.title,description:item.description||"",url:item.url,domain:item.domain,intent:h.intent,matchedTerms:h.matched,areaMatch:h.areaMatch,fresh:h.fresh};});
   const radar=buildOpportunityRadar(radarInput,category,area);
   // GDELT news is not buyer intent. When intent radar is empty, surface low-confidence research topics separately.
   const growthRadar=radar.slice(0,4);
   const radarSaved:any[]=[];

   for(const opp of growthRadar){
    const fingerprint=weeklyOpportunityFingerprint(biz.id,opp.theme);
    const saveOpp=await admin.rpc("upsert_leadpilot_growth_opportunity",{p_business_id:biz.id,p_run_id:runId,p_fingerprint:fingerprint,p_theme:opp.theme,p_title:opp.title,p_summary:opp.summary,p_quality_score:opp.quality_score,p_signal_count:opp.signal_count,p_evidence_urls:opp.evidence_urls,p_recommended_action:opp.recommended_action});
    if(!saveOpp.error&&saveOpp.data){radarSaved.push({...opp,id:saveOpp.data});}
   }
   const experimentStatus=radarSaved.length?await createGrowthExperiment(admin,biz,area,category,radarSaved[0]):"no-qualified-opportunity";

   const searxngContentHealth=evaluateProviderContentHealth({enabled:searxngApproved,successes:searxngSuccess,failures:searxngFailure,coolingDown:searxngCooldown,...searxngYieldStats});
   const blueskyContentHealth=evaluateProviderContentHealth({enabled:blueskyApproved,successes:blueskySuccess,failures:blueskyFailure,coolingDown:blueskyCooldown,...blueskyYieldStats});
   const tavilyContentHealth=evaluateProviderContentHealth({enabled:tavilyApproved,successes:tavilySuccess,failures:tavilyFailure,coolingDown:tavilyCooldown,...tavilyYieldStats});
   const searxngSourceStatus=searxngContentHealth.status;
   const blueskySourceStatus=blueskyContentHealth.status;
   const tavilySourceStatus=tavilyContentHealth.status;
   await saveSourceHealth(admin,biz.id,"google_news_rss","disabled","Disabled by customer-only discovery policy. News articles are never searched, stored, scored, or added to CRM.");
   await saveSourceHealth(admin,biz.id,"bing_news_rss","disabled","Disabled by customer-only discovery policy. News articles are never searched, stored, scored, or added to CRM.");
   await saveSourceHealth(admin,biz.id,"gdelt_free_news_search","disabled","Disabled by customer-only discovery policy. News articles are never searched, stored, scored, or added to CRM.");
   await saveSourceHealth(admin,biz.id,"duckduckgo_public_search","disabled","Disabled: automated HTML search is not used; source permissions are not approved.");
   // reddit_public_rss is intentionally absent from ai_discovery_sources; do not write a health row for it.
   if(shouldPersistSourceRunStatus(searxngApproved,searxngCooldown,searxngSuccess,searxngFailure))await saveSourceHealth(admin,biz.id,"searxng_self_hosted",searxngSourceStatus,"Self-hosted SearXNG JSON search. "+searxngContentHealth.reason+"; raw="+searxngContentHealth.rawResults+", approved_posts="+searxngContentHealth.approvedPublicPosts+", fresh_posts="+searxngContentHealth.freshPublicPosts+", qualified_buyer_posts="+searxngContentHealth.qualifiedBuyerPosts+", locality_matched_qualified_posts="+searxngContentHealth.localityMatchedQualifiedBuyerPosts+". Transport success is not counted as buyer-post yield. "+safeFailureSummary(providerErrors.join(" | "), "provider_search"));
   if(tavilyApproved&&!quotaDeferred&&!tavilyCooldown)await saveSourceHealth(admin,biz.id,"tavily_search",tavilySourceStatus,"Tavily basic search for public customer-authored posts only. "+tavilyContentHealth.reason+"; raw="+tavilyContentHealth.rawResults+", approved_posts="+tavilyContentHealth.approvedPublicPosts+", fresh_posts="+tavilyContentHealth.freshPublicPosts+", qualified_buyer_posts="+tavilyContentHealth.qualifiedBuyerPosts+", locality_matched_qualified_posts="+tavilyContentHealth.localityMatchedQualifiedBuyerPosts+". News/article URLs are discarded. "+safeFailureSummary(providerErrors.join(" | "), "provider_search"));
    if(shouldPersistSourceRunStatus(blueskyApproved,blueskyCooldown,blueskySuccess,blueskyFailure))await saveSourceHealth(admin,biz.id,"bluesky_public_search",blueskySourceStatus,"Official public Bluesky search API. "+blueskyContentHealth.reason+"; raw="+blueskyContentHealth.rawResults+", approved_posts="+blueskyContentHealth.approvedPublicPosts+", fresh_posts="+blueskyContentHealth.freshPublicPosts+", qualified_buyer_posts="+blueskyContentHealth.qualifiedBuyerPosts+", locality_matched_qualified_posts="+blueskyContentHealth.localityMatchedQualifiedBuyerPosts+". Only public post text and post URLs are processed; no contact details are inferred. "+safeFailureSummary(providerErrors.join(" | "), "provider_search"));
   const contactEvidenceDiagnostics=candidates.reduce((acc:any,item:any)=>{const evidence=detectExplicitContactEvidence([item.title,item.description].filter(Boolean).join(" "));if(evidence.hasEmail)acc.emailPresenceCount++;if(evidence.hasIndianPhone)acc.indianPhonePresenceCount++;if(evidence.hasAnyContact)acc.anyContactPresenceCount++;return acc;},{emailPresenceCount:0,indianPhonePresenceCount:0,anyContactPresenceCount:0});
   let savedCount=0,explicitCount=0,questionCount=0,newCount=0,prospectsCreated=0;
   // Prepare eligible records, then duplicate-check and write in batches instead of serial DB round-trips.
   const eligible:any[]=[];
   const qualificationRejectionCounts:Record<string,number>={};
   const qualificationRejectionCountsByProvider:Record<string,Record<string,number>>={};
   for(let i=0;i<candidates.length;i++){
    const item=candidates[i],evidence=(item.title+" — "+(item.description||"")+" — "+item.domain+" — "+item.date).slice(0,2000),heur=classify(evidence,terms,area,item.date,false),aiItem=ai?.find((x:any)=>Number(x.id)===i);
    const intent=heur.intent,heuristicScore=Math.round(Math.max(0,Math.min(100,heur.score))),matched=heur.matched;
    const locationEvidence=matchSourceLocationEvidence([item.title,item.description].filter(Boolean).join(" "),configuredServiceAreas,item.authorProfileDescription||"");
    // AI enrichment is conservative: it may lower a heuristic score, never promote a weak signal.
    const aiRelevance=Number(aiItem?.relevance_score);
    const qualificationScore=Number.isFinite(aiRelevance)?Math.min(heuristicScore,Math.max(0,Math.min(100,Math.round(aiRelevance)))):heuristicScore;
    const rejectionReasons=qualificationRejectionReasons({item,heuristic:heur,score:qualificationScore,aiItem,locationEvidence:{required:configuredServiceAreas.length>0,matched:locationEvidence.matched}});
    for(const reasonCode of rejectionReasons){
     qualificationRejectionCounts[reasonCode]=(qualificationRejectionCounts[reasonCode]||0)+1;
     // Attribute a deduplicated post to every provider that returned its URL.
     // This avoids silently losing a source's contribution when another provider
     // supplied the richer title/description and became the retained record.
     const providerKeys:string[]=Array.from(new Set<string>((Array.isArray(item.provider_sources)?item.provider_sources:[item.provider||"unknown"]).map((value:any):string=>/^[a-z0-9_]{2,64}$/i.test(String(value||""))?String(value):"unknown")));
     for(const providerKey of providerKeys){
      const providerReasons=qualificationRejectionCountsByProvider[providerKey]||(qualificationRejectionCountsByProvider[providerKey]={});
      providerReasons[reasonCode]=(providerReasons[reasonCode]||0)+1;
     }
    }
    if(rejectionReasons.length)continue;
    // Priority scoring runs only after the strict qualification gate has passed.
    const priority=calculateLeadPriorityScore({text:evidence,baseScore:qualificationScore});
    const score=priority.priorityScore;
    const priorityEvidence=priority.signals.length?priority.signals.map(x=>x.label).join(", "):"No additional urgency, budget, timeline or quantity stated";
    const summary=String(aiItem?.summary||item.title||"Public web intent signal").slice(0,500),reason=("Matched business terms: "+matched.join(", ")+"; buyer role: "+heur.buyerRole+"; location evidence: "+(locationEvidence.matched?"present in source post text":"not applicable for nationwide scope")+"; source publication date: "+item.date+"; review priority: "+score+"/100; explicit buying signals: "+priorityEvidence).slice(0,650),dedupe=publicPostDedupeKey(item.url);
    eligible.push({item,evidence,intent,score,qualificationScore,prioritySignals:priority.signalKeys,summary,reason,dedupe,locationEvidence:locationEvidence.matches});
   }
   for(let start=0;start<eligible.length;start+=20){
    const batch=eligible.slice(start,start+20),keys=batch.map(x=>x.dedupe);
    const existingRes=await admin.from("ai_discovery_signals").select("dedupe_key,verification_status").eq("business_id",biz.id).in("dedupe_key",keys);
    if(existingRes.error)throw existingRes.error;
    const existingByKey=new Map((existingRes.data||[]).map((x:any)=>[x.dedupe_key,x.verification_status]));
    const payloads=batch.map(x=>({business_id:biz.id,run_id:runId,source_name:(x.item.domain||"Public search")+" (automatic discovery)",source_url:x.item.url,evidence:(x.summary+" — "+x.reason+" — "+x.evidence).slice(0,2000),intent_type:x.intent,signal_date:toSignalDate(x.item.date),score:x.score,verification_status:existingByKey.get(x.dedupe)||"pending",dedupe_key:x.dedupe,location_evidence:x.locationEvidence||[]}));
    const saved=await admin.from("ai_discovery_signals").upsert(payloads,{onConflict:"business_id,dedupe_key"}).select("id,dedupe_key");
    if(saved.error)throw saved.error;
    savedCount+=saved.data?.length||0;newCount+=batch.filter(x=>!existingByKey.has(x.dedupe)).length;explicitCount+=batch.filter(x=>x.intent==="explicit").length;questionCount+=batch.filter(x=>x.intent==="question").length;
    // Every qualified signal must appear in the owner-facing prospects review queue.
    // These are potential prospects only; no CRM lead or contact is fabricated.
    const signalByKey=new Map((saved.data||[]).map((row:any)=>[row.dedupe_key,row.id]));
    const prospectRows=batch.map(x=>({business_id:biz.id,signal_id:signalByKey.get(x.dedupe),title:x.summary.slice(0,500),source_url:x.item.url,evidence_summary:(x.reason+" — "+x.evidence).slice(0,2000),score:x.score,status:"needs_contact_verification",location_evidence:x.locationEvidence||[]})).filter((row:any)=>!!row.signal_id);
    if(prospectRows.length){
     const prospectSave=await admin.from("leadpilot_public_prospects").upsert(prospectRows,{onConflict:"business_id,signal_id",ignoreDuplicates:true}).select("id");
     if(prospectSave.error)throw prospectSave.error;
     prospectsCreated+=prospectSave.data?.length||0;
    }
   }
   const note=provider==="none"?"Approved customer-post search is not connected. News and article sources are disabled.":noQueriesGenerated?"No buyer-intent search queries were generated for this business category; no provider request was attempted.":quotaDeferred?quotaDeferredReason:searxngCooldown?"SearXNG source is cooling down after repeated provider failures; no search request was made.":tavilyCooldown?"Tavily source is cooling down after repeated provider failures; no search request was made.":blueskyCooldown?"Bluesky source is cooling down after repeated provider failures; no search request was made.":candidates.length>0?"Only public community/social post URLs are retained. A post becomes a potential buyer signal only after customer-intent checks; no contact is inferred and no lead is confirmed automatically.":all.length>0?`Search providers returned ${all.length} result(s), but none matched the approved public-post URL policy. No raw result was promoted to a prospect or lead.`:"No matching public customer-authored posts were returned by the approved providers. News, articles, ads, and generic pages were not used as leads.";
   const safeDiagnostics=sanitizeProviderDiagnostics({searxngStats,queryDiagnostics});
   const report:any={business_name:biz.name,area,niche:category,queries,provider_queries:[...searxngQueries,...blueskyQueries],search_query_diagnostics:safeDiagnostics.queries,searxng_search_diagnostics:safeDiagnostics.searxng,source_date_diagnostics:sourceDateDiagnostics,provider:provider==="searxng_customer_posts"?(blueskyApproved?"SearXNG + Bluesky public customer-post search":"SearXNG public customer-post search"):provider==="tavily_customer_posts"?"Tavily public customer-post search":provider==="bluesky_customer_posts"?"Bluesky public customer-post search":"No approved customer-post source",provider_results_returned:all.length,public_post_contact_evidence:contactEvidenceDiagnostics,contact_verification_status:"manual_verification_required",qualification_rejection_reasons:qualificationRejectionCounts,qualification_rejection_reasons_by_provider:qualificationRejectionCountsByProvider,candidate_selection:{input:candidateSelection.inputCount,selected:candidateSelection.selectedCount,omitted:candidateSelection.omittedCount,available_by_provider:candidateSelection.availableByProvider,selected_by_provider:candidateSelection.selectedByProvider},deduped_candidate_source_provenance:candidateSourceProvenance,raw_search_results_saved:rawSearchSaved,approved_public_post_urls:candidateDedupe.items.length,rejected_non_post_results:Math.max(0,all.length-candidateDedupe.items.length),duplicate_public_post_urls:candidateDedupe.duplicateUrlCount,rejected_public_post_urls:candidateDedupe.rejectedUrlCount,public_customer_posts:candidates.length,raw_customer_posts_saved:candidates.length,verified_leads_created:0,lead_generation_status:provider==="none"?"external_search_not_connected":quotaDeferred?"search_deferred_by_shared_free_quota":(searxngCooldown||tavilyCooldown||blueskyCooldown)?"source_cooldown":noQueriesGenerated?"no_buyer_queries_generated":(explicitCount+questionCount)>0?"potential_buyer_prospects_pending_contact_verification":candidates.length>0?"customer_posts_found_no_qualified_buyers":"no_customer_posts_found",pending_search_candidates:savedCount,prospects_created:prospectsCreated,new_candidates:newCount,explicit_intent_candidates:explicitCount,question_candidates:questionCount,ai_classification:ai?"optional_llm_enrichment":"enhanced_free_rules_v7_category_synonyms",automatic_content_draft:contentDraftStatus,opportunity_radar_themes:radarSaved.length,news_research_themes:0,marketing_experiment_status:experimentStatus,external_search_status:provider==="none"?"not_connected":quotaDeferred?"shared_free_tier_hourly_limit":"customer_authored_posts_only",provider_readiness:readiness,source_health:{searxng_content_health:searxngContentHealth,bluesky_content_health:blueskyContentHealth,tavily_content_health:tavilyContentHealth,searxng:searxngCooldown?"cooldown":searxngSourceStatus,searxng_success:searxngSuccess,searxng_failure:searxngFailure,tavily:quotaDeferred?"deferred_by_shared_free_quota":tavilyCooldown?"cooldown":tavilySourceStatus,tavily_success:tavilySuccess,tavily_failure:tavilyFailure,bluesky:blueskyCooldown?"cooldown":blueskySourceStatus,bluesky_success:blueskySuccess,bluesky_failure:blueskyFailure,news_sources:"disabled",duckduckgo:"disabled",reddit:"disabled_terms_review"},external_search_error_count:providerErrors.length,note};
   const now=new Date().toISOString();
   const attemptedProviderQueries=queryDiagnostics.filter((item:any)=>item.status==="success"||item.status==="failed");
   const providerFailed=approved&&attemptedProviderQueries.length>0&&attemptedProviderQueries.every((item:any)=>item.status==="failed");
   const runStatus=providerFailed?"failed":"completed";
   const failureNote=providerFailed?"Approved customer-post provider did not complete a search. No news or restricted-scraping fallback is used. "+safeFailureSummary(providerErrors.join(" | "), "provider_search"):provider==="none"?"No approved public customer-post search provider is connected. Direct enquiry forms and consent-based buyer requests remain available; no public-web prospects are fabricated.":note;
   const runUpdate=await admin.from("ai_discovery_runs").update({status:runStatus,completed_at:now,signals_found:newCount,leads_created:0,source_name:provider==="searxng_customer_posts"?(blueskyApproved?"SearXNG + Bluesky customer-authored posts only":searxngCooldown?"SearXNG source cooldown":"SearXNG customer-authored posts only"):provider==="tavily_customer_posts"?(quotaDeferred?"Tavily free-tier search deferred":tavilyCooldown?"Tavily source cooldown":"Tavily customer-authored posts only"):provider==="bluesky_customer_posts"?(blueskyCooldown?"Bluesky source cooldown":"Bluesky customer-authored posts only"):"Scheduled discovery — approved customer-post search not connected",error_summary:providerFailed?failureNote:null}).eq("id",runId).select("id,status").maybeSingle();
   const runWrite=verifyDiscoveryRunWrite(runUpdate,runStatus);
   if(!runWrite.ok){const failure=new Error("discovery_run_update_unverified:"+runWrite.reason);(failure as any).stage="run_update";throw failure;}
   const retryDecision=providerFailed?evaluateDiscoveryRetry({jobId:job.id,businessId:biz.id,attempts:Number(job.attempts||1),error:providerErrors.join(" | ")||failureNote,now:Date.now()}):null;
   const retryQueuePatch=providerFailed?buildDiscoveryRetryQueuePatch(retryDecision,now):buildCompletedDiscoveryQueuePatch(now);
   const observability=buildDiscoveryRunObservability({startedAt:started,completedAt:now,attempt:Number(job.attempts||0),queryDiagnostics,providerResults:all.length,publicPosts:candidates.length,qualifiedCandidates:eligible.length,prospectsCreated,providerError:providerErrors.join(" | "),retryDecision,queueState:retryQueuePatch.queueState,searchDiagnostics:searxngStats,sourceDateDiagnostics,qualificationRejectionCounts,duplicatePublicPosts:candidateDedupe.duplicateUrlCount,rejectedPublicPostUrls:candidateDedupe.rejectedUrlCount,locationRejected:qualificationRejectionCounts.source_location_not_found||0});
   report.observability=observability;
   const jobUpdate=await admin.from("ai_discovery_jobs").update({...retryQueuePatch.update,metadata:{...(job.metadata||{}),report,observability,retry_decision:retryDecision,retry_queue_state:retryQueuePatch.queueState}}).eq("id",job.id).select("id,status").maybeSingle();
   const queueWrite=verifyDiscoveryJobQueueWrite(jobUpdate,retryQueuePatch.update.status);
   if(!queueWrite.ok){const failure=new Error("discovery_job_queue_update_unverified:"+queueWrite.reason);(failure as any).stage="job_queue_update";throw failure;}
   reports.push({job_id:job.id,run_id:runId,report,status:runStatus});
  }catch(e){
   const message=e instanceof Error?e.message:String(e),now=new Date().toISOString();
   const errorCode=String((e as any)?.errorCode||"").slice(0,8);
   const stage=String((e as any)?.stage||"worker");
   if(runId){const failedRunUpdate=await admin.from("ai_discovery_runs").update({status:"failed",completed_at:now,error_summary:safeFailureSummary(message,stage)}).eq("id",runId).select("id,status").maybeSingle();const failedRunWrite=verifyDiscoveryRunWrite(failedRunUpdate,"failed");if(!failedRunWrite.ok)console.error("Discovery run failure-state update unverified",runId,failedRunWrite.reason,failedRunUpdate.error?.message||"");}
   const retryDecision=evaluateDiscoveryRetry({jobId:job.id,businessId:job.business_id,attempts:Number(job.attempts||1),error:message,errorCode,permanent:(e as any)?.permanent===true,now:Date.now()});
   const retryQueuePatch=buildDiscoveryRetryQueuePatch(retryDecision,now);
   const observability=buildDiscoveryRunObservability({startedAt:started,completedAt:now,attempt:Number(job.attempts||0),providerError:message,errorKind:"worker_exception",retryDecision,queueState:retryQueuePatch.queueState});
   (observability as any).failure_stage=stage;
   (observability as any).error_code=errorCode||null;
   const failureUpdate=await admin.from("ai_discovery_jobs").update({...retryQueuePatch.update,metadata:{...(job.metadata||{}),observability,retry_decision:retryDecision,retry_queue_state:retryQueuePatch.queueState}}).eq("id",job.id).select("id,status").maybeSingle();
   const failureWrite=verifyDiscoveryJobQueueWrite(failureUpdate,retryQueuePatch.update.status);
   if(!failureWrite.ok)console.error("Discovery job failure-state update unverified",job.id,failureWrite.reason,failureUpdate.error?.message||"");
   reports.push({job_id:job.id,error:message,observability});
  }
 }));
 return json({success:true,stale_recovery:staleRecovery,claimed:jobs.length,claim_rejected:batchSelection.rejectedCount,claim_released:rejectedClaimedJobs.length,claim_diagnostics:batchSelection.rejected,processed:reports,worker_version:"buyer-intent-engine-v31-safe-multi-business-batches"});
});