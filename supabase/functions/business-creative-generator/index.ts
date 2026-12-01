import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]||c));
const text=(v:any,max=180)=>String(v||"").trim().slice(0,max);
const wrap=(s:string,max:number)=>{const words=s.split(/\s+/);const lines:string[]=[];let line="";for(const w of words){if((line+" "+w).trim().length>max&&line){lines.push(line);line=w;}else line=(line+" "+w).trim();}if(line)lines.push(line);return lines.slice(0,3)};
const svg=(b:any,headline:string,sub:string,cta:string,format:"square"|"banner",imageData?:string)=>{
 const width=format==="square"?1080:1500,height=format==="square"?1080:800,name=text(b.name,60),area=text(b.location,90),niche=text(b.niche||b.business_type,70),services=text(Array.isArray(b.services)?b.services.join(" • "):b.services,150);
 const titleLines=wrap(headline,format==="square"?25:34),subLines=wrap(sub,format==="square"?38:52);
 const titleY=format==="square"?400:330,subY=titleY+titleLines.length*68+25;
 const title=titleLines.map((l,i)=>'<text x="84" y="'+(titleY+i*68)+'" font-family="Arial, sans-serif" font-weight="800" font-size="'+(format==="square"?58:66)+'" fill="#ffffff">'+esc(l)+'</text>').join("");
 const subtitle=subLines.map((l,i)=>'<text x="88" y="'+(subY+i*40)+'" font-family="Arial, sans-serif" font-size="30" fill="#f1f5f9">'+esc(l)+'</text>').join("");
 const visual=imageData?'<image href="'+imageData+'" x="0" y="0" width="'+width+'" height="'+height+'" preserveAspectRatio="xMidYMid slice"/>':'<rect width="'+width+'" height="'+height+'" fill="#0e2239"/><circle cx="'+(width*.82)+'" cy="'+(height*.3)+'" r="'+(height*.28)+'" fill="#f08a24" opacity=".22"/><circle cx="'+(width*.9)+'" cy="'+(height*.8)+'" r="'+(height*.3)+'" fill="#24a5a4" opacity=".20"/>';
 const brandY=height-100;
 return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'">'+visual+'<rect width="'+width+'" height="'+height+'" fill="#061426" opacity=".60"/><rect x="54" y="54" width="'+(width-108)+'" height="'+(height-108)+'" rx="34" fill="none" stroke="#ffffff" stroke-opacity=".32" stroke-width="2"/><rect x="86" y="90" width="12" height="78" rx="6" fill="#f59e0b"/><text x="122" y="145" font-family="Arial,sans-serif" font-size="34" font-weight="700" fill="#ffffff">'+esc(name)+'</text><text x="90" y="220" font-family="Arial,sans-serif" font-size="24" letter-spacing="3" fill="#fbbf24">'+esc(niche.toUpperCase())+(area?' · '+esc(area.toUpperCase()):'')+'</text>'+title+subtitle+'<text x="90" y="'+(subY+subLines.length*42+20)+'" font-family="Arial,sans-serif" font-size="23" fill="#e2e8f0">'+esc(services)+'</text><rect x="84" y="'+(height-185)+'" width="430" height="70" rx="18" fill="#f59e0b"/><text x="112" y="'+(height-140)+'" font-family="Arial,sans-serif" font-size="29" font-weight="700" fill="#102033">'+esc(cta)+'</text><text x="90" y="'+brandY+'" font-family="Arial,sans-serif" font-size="22" fill="#f8fafc">'+esc(text(b.phone,40)||text(b.website,60)||"Contact us for details")+'</text><text x="'+(width-90)+'" y="'+brandY+'" text-anchor="end" font-family="Arial,sans-serif" font-size="20" fill="#cbd5e1">Local · Helpful · Professional</text></svg>';
};
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return json({error:"POST required"},405);
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY");if(!url||!anon)return json({error:"Backend configuration missing"},500);
 const auth=req.headers.get("Authorization")||"",client=createClient(url,anon,{global:{headers:{Authorization:auth}}});
 const {data:{user},error:authErr}=await client.auth.getUser();if(authErr||!user)return json({error:"Sign in required"},401);
 let body:any;try{body=await req.json()}catch{return json({error:"Invalid JSON"},400)}
 const id=text(body.business_id,80);if(!id)return json({error:"business_id required"},400);
 const {data:b,error}=await client.from("businesses").select("id,name,owner_user_id,business_type,niche,description,location,services,phone,website").eq("id",id).single();
 if(error||b.owner_user_id!==user.id)return json({error:"Business access denied"},403);
 const headline=text(body.headline,100)||"Discover what suits your needs";
 const sub=text(body.subheadline,180)||text(b.description,180)||"Share your requirements and get helpful information.";
 const cta=text(body.cta,45)||"Message us for details";
 let imageData:string|undefined,provider="template";
 const key=Deno.env.get("OPENAI_API_KEY");
 if(key){
  const prompt="Create a high-quality professional marketing background image for this local business. Image only, absolutely no text, letters, logos, watermarks, phone numbers, or UI. Visually represent business category and services; clean modern commercial photography/art direction, strong composition with negative space for text overlay. Business: "+text(b.name,80)+"; category: "+text(b.niche||b.business_type,80)+"; services: "+text(Array.isArray(b.services)?b.services.join(", "):b.services,160)+"; area: "+text(b.location,100)+". Avoid depicting specific claims or certifications.";
  try{const r=await fetch("https://api.openai.com/v1/images/generations",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+key},body:JSON.stringify({model:"gpt-image-1",prompt,size:"1536x1024",quality:"medium",n:1})});if(r.ok){const d=await r.json();if(d.data?.[0]?.b64_json){imageData="data:image/png;base64,"+d.data[0].b64_json;provider="OpenAI image generation";}}}catch{}
 }
 const assets=[{format:"square",name:"Professional social post",svg:svg(b,headline,sub,cta,"square",imageData)},{format:"banner",name:"Wide marketing banner",svg:svg(b,headline,sub,text(b.phone,40)||text(b.website,60)||"Contact us","banner",imageData)}];
 return json({status:"generated",provider,assets,profile:{name:b.name,category:b.niche||b.business_type,area:b.location},disclaimer:"Generated creative. Please review business details, claims and contact information before publishing."});
});
