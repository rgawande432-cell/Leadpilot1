import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "public, max-age=60, s-maxage=60" },
  });

const clean = (value: string | null, max = 120) => String(value || "").trim().slice(0, max).toLowerCase();

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "GET") return json({ error: "GET required" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "Directory service unavailable" }, 500);

  const params = new URL(req.url).searchParams;
  const q = clean(params.get("q"), 100);
  const area = clean(params.get("area"), 100);
  const category = clean(params.get("category"), 100);
  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  const { data, error } = await db
    .from("businesses")
    .select("id,name,business_type,niche,description,location,services,website,phone,public_listing_enabled,public_phone_enabled")
    .eq("public_listing_enabled", true)
    .order("name", { ascending: true })
    .limit(250);

  if (error) return json({ error: "Could not load public business listings" }, 500);

  const businesses = (data || []).filter((business: any) => {
    const text = [
      business.name, business.business_type, business.niche, business.description,
      business.location, ...(Array.isArray(business.services) ? business.services : []),
    ].join(" ").toLowerCase();
    if (q && !text.includes(q)) return false;
    if (area && !String(business.location || "").toLowerCase().includes(area)) return false;
    if (category && ![business.business_type, business.niche, ...(Array.isArray(business.services) ? business.services : [])]
      .join(" ").toLowerCase().includes(category)) return false;
    return true;
  }).map((business: any) => ({
    id: business.id,
    name: business.name,
    business_type: business.business_type,
    niche: business.niche,
    description: business.description || "",
    location: business.location || "",
    services: Array.isArray(business.services) ? business.services : [],
    website: business.website || null,
    phone: business.public_phone_enabled === true ? business.phone || null : null,
  }));

  return json({
    success: true,
    count: businesses.length,
    businesses,
    filters: { q, area, category },
    checked_at: new Date().toISOString(),
    privacy: "Only businesses that enabled public profile listing are included. Phone numbers are returned only when the owner separately enabled public phone display.",
  });
});
