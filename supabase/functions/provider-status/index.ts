import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});if(req.method!=="POST")return json({error:"POST required"},405);
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY");if(!url||!anon)return json({error:"Supabase configuration missing"},500);
 const auth=req.headers.get("Authorization")||"",client=createClient(url,anon,{global:{headers:{Authorization:auth}}});
 const {data:{user},error}=await client.auth.getUser();if(error||!user)return json({error:"Sign-in required"},401);
 let body;try{body=await req.json()}catch{return json({error:"Invalid JSON"},400)}
 const businessId=String(body.business_id||"");if(!businessId)return json({error:"business_id required"},400);
 const {data:b,error:bErr}=await client.from("businesses").select("id,owner_user_id").eq("id",businessId).single();if(bErr||b.owner_user_id!==user.id)return json({error:"Business access denied"},403);
 const {data:sources,error:sErr}=await client.from("ai_discovery_sources").select("source_key,display_name,enabled,requires_credentials,terms_reviewed").order("display_name");if(sErr)return json({error:"Source catalog unavailable"},500);
 const get=(key:string)=>sources.find((s:any)=>s.source_key===key),tavily=get("tavily_search"),bluesky=get("bluesky_public_search"),gdelt=get("gdelt_free_news_search");
 const tavilyConfigured=!!Deno.env.get("TAVILY_API_KEY"),tavilyStatus=!tavily?.enabled?"disabled":!tavily?.terms_reviewed?"terms_review_required":!tavilyConfigured?"not_connected":"connected";
 let blueskyReachable=false,blueskyHttpStatus:number|null=null;
 if(bluesky?.enabled&&bluesky?.terms_reviewed){
  for(const host of ["https://public.api.bsky.app","https://api.bsky.app"]){
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4000);
   try{const ping=await fetch(host+"/xrpc/app.bsky.feed.searchPosts?q=India&limit=1",{headers:{"Accept":"application/json","User-Agent":"UrbanLeadsAI/1.0 (+https://urbanbuying.com)","Origin":"https://bsky.app","Referer":"https://bsky.app/"},signal:controller.signal});if(ping.ok){const payload=await ping.json();blueskyReachable=Array.isArray(payload?.posts);if(blueskyReachable)break;}else{blueskyHttpStatus=ping.status;}}catch{}finally{clearTimeout(timer);}
  }
 }
 const blueskyStatus=!bluesky?.enabled?"disabled":!bluesky?.terms_reviewed?"terms_review_required":blueskyReachable?"connected_public_api":"temporarily_unavailable";
 const gdeltStatus=!gdelt?.enabled?"disabled":!gdelt?.terms_reviewed?"terms_review_required":"disabled_news_only";
 const searchReady=blueskyStatus==="connected_public_api"||tavilyStatus==="connected",openaiConfigured=!!Deno.env.get("OPENAI_API_KEY");
 return json({status:"checked",providers:{
  tavily_web_search:{configured:tavilyConfigured,enabled:!!tavily?.enabled,terms_reviewed:!!tavily?.terms_reviewed,status:tavilyStatus},
  bluesky_public_search:{configured:true,enabled:!!bluesky?.enabled,terms_reviewed:!!bluesky?.terms_reviewed,status:blueskyStatus,http_status:blueskyHttpStatus,role:"public_customer_post_discovery",credentials_required:false},
  customer_intent_discovery:{connected:searchReady,status:searchReady?"active":"not_connected",primary:blueskyStatus==="connected_public_api"&&!tavilyConfigured?"Bluesky public API":tavilyStatus==="connected"?"Tavily":"none"},
  inbound_enquiry_capture:{configured:true,status:"active",channels:["public_business_directory","direct_business_enquiry_form","consent_based_buyer_request_portal"],business_opt_in_required:true},
  gdelt_free_news_search:{configured:true,enabled:!!gdelt?.enabled,terms_reviewed:!!gdelt?.terms_reviewed,status:gdeltStatus,role:"news_only_not_leads"},
  openai_content_generation:{configured:openaiConfigured,status:openaiConfigured?"connected":"free_business_templates"},
  meta_facebook_instagram:{connected:false},google_business_profile:{connected:false},whatsapp_opt_in:{connected:false}
 },catalog:sources.map(s=>({source_key:s.source_key,display_name:s.display_name,enabled:s.enabled,credentials_required:s.requires_credentials,terms_reviewed:s.terms_reviewed})),checked_at:new Date().toISOString(),note:searchReady?"Public customer-post discovery is reachable. Public signals remain prospects until owner verification; only consented customer submissions become CRM enquiries.":"External public-post search is currently unavailable. The direct enquiry form, public directory and consent-based buyer-request portal remain active. Business owners must explicitly opt in before receiving shared buyer requests; no fake leads are created."});
});
