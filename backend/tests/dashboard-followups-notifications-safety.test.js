import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const followupStart = html.indexOf("async function renderF()");
const followupEnd = html.indexOf("let notificationSoundEnabled", followupStart);
assert.notEqual(followupStart, -1, "follow-up renderer exists");
assert.notEqual(followupEnd, -1, "notification section follows follow-ups");
const followups = html.slice(followupStart, followupEnd);
const notificationStart = followupEnd;
const notificationEnd = html.indexOf("setInterval(()=>{if(document.visibilityState!=='hidden')renderNotices();},60000)", notificationStart);
assert.notEqual(notificationEnd, -1, "notification polling exists");
const notifications = html.slice(notificationStart, notificationEnd);

test("follow-up reads and mutations are scoped to the active business", () => {
  assert.match(followups, /from\('leadpilot_followups'\)[\s\S]*?\.eq\('business_id',biz\.id\)/);
  assert.match(followups, /insert\(\{business_id:biz\.id,lead_id:linkedLead\?\.id\|\|null,lead_reference:leadReference,due_at:/);
  assert.match(followups, /update\(\{completed_at:[\s\S]*?\.eq\('business_id',biz\.id\)/);
  assert.match(followups, /delete\(\)[\s\S]*?\.eq\('business_id',biz\.id\)/);
});

test("follow-up user content is HTML escaped before rendering", () => {
  assert.match(followups, /esc\(x\.lead_reference\)/);
  assert.match(followups, /esc\(x\.note\|\|''\)/);
  assert.match(followups, /esc\(new Date\(x\.due_at\)\.toLocaleString\(\)\)/);
});

test("notification reads, updates and deletes stay business-scoped", () => {
  assert.match(notifications, /from\('leadpilot_notifications'\)[\s\S]*?\.eq\('business_id',biz\.id\)/);
  assert.match(notifications, /update\(\{read_at:[\s\S]*?\.eq\('business_id',biz\.id\)/);
  assert.match(notifications, /delete\(\)[\s\S]*?\.eq\('business_id',biz\.id\)/);
});

test("notification sound is opt-in and polling pauses while the page is hidden", () => {
  assert.match(notifications, /notificationSoundEnabled=localStorage\.getItem\([^)]*\)==='on'/);
  assert.match(notifications, /if\(!notificationSoundEnabled\)return/);
  assert.match(html, /setInterval\(\(\)=>\{if\(document\.visibilityState!=='hidden'\)renderNotices\(\);\},60000\)/);
});

test("Raw Searches archive is removed from the visible dashboard", () => {
  assert.doesNotMatch(html, /id="toggleRawSearches"/);
  assert.doesNotMatch(html, /id="rawSearchesPanel"/);
  assert.doesNotMatch(html, /id="rawSearchesContent"/);
});

test("Raw search cards are compact and keep long evidence inside an optional disclosure", () => {
  assert.match(html, /\.limit\(20\);[\s\S]*?Raw search records are temporarily unavailable/);
  assert.match(html, /raw-result-card/);
  assert.match(html, /<details><summary>View raw evidence<\/summary>/);
  assert.match(html, /snippet\.length>420/);
  assert.doesNotMatch(html, /<p>'\+esc\(r\.snippet\|\|'No snippet available'\)\+'<\/p>/);
});

test("research archives do not load during dashboard initialization", () => {
  const start = html.indexOf("async function load(){");
  const end = html.indexOf("const q=await db.from('leads').select(", start);
  assert.ok(start >= 0 && end > start, "dashboard loader exists");
  const loader = html.slice(start, end);
  assert.doesNotMatch(loader, /loadRawSearches\(\)|loadGrowthEngine\(\)|loadDemandIntelligence\(\)/);
  assert.match(html, /id="aiGrowthEngine" style="display:none"/);
  assert.match(html, /id="demandIntelligencePanel" style="display:none"/);
  assert.doesNotMatch(loader, /loadGrowthEngine\(\)|loadDemandIntelligence\(\)/);
});

test("Demand Intelligence research results are not displayed on the dashboard", () => {
  assert.match(html, /id="demandIntelligencePanel" style="display:none"/);
  assert.match(html, /id="aiGrowthEngine" style="display:none"/);
  assert.doesNotMatch(html, /loadGrowthEngine\(\);loadDemandIntelligence\(\)/);
});

test("CRM enquiries are loaded from the leads table, separately from public search research", () => {
  const start = html.indexOf("const q=await db.from('leads').select(");
  assert.ok(start >= 0, "CRM reads saved leads");
  const query = html.slice(start, start + 650);
  assert.match(query, /\.eq\('business_id',biz\.id\)/);
  assert.doesNotMatch(query, /ai_discovery_search_results|leadpilot_public_prospects/);
});

test("opening a linked follow-up refreshes CRM before reporting a stale enquiry", () => {
  assert.match(followups, /let leadButton=document\.querySelector\('\[data-savelead=/);
  assert.match(followups, /if\(!leadButton\)\{await load\(\);leadButton=document\.querySelector/);
  assert.match(followups, /linked CRM enquiry is no longer available for this business/);
});


test("UrbanBuying digital marketing services are available in the existing dashboard", () => {
  assert.match(html, /data-nav="marketingServices">Marketing Services/);
  assert.match(html, /id="marketingServices"/);
  for (const service of ["Website Development", "Facebook Ads", "Instagram Ads", "Google Ads", "Branding"]) {
    assert.ok(html.includes(service), "missing service card: " + service);
  }
  assert.match(html, /Ad spend is separate and paid directly by the client to Meta/);
  assert.match(html, /Ad spend is separate and paid directly by the client to Google/);
  assert.match(html, /id="copyMarketingBrief"/);
  assert.match(html, /navigator\.clipboard\.writeText\(brief\)/);
  assert.match(html, /No request has been sent/);
  assert.match(html, /marketing-service-grid[\s\S]*?grid-template-columns:1fr/);
});


test("Digital marketing service enquiries submit to a private authenticated inbox", () => {
  const migration = readFileSync(new URL("../../supabase/migrations/20261211160000_urbanbuying_digital_service_enquiries.sql", import.meta.url), "utf8");
  assert.match(html, /id="submitMarketingEnquiry"/);
  assert.match(html, /from\('urbanbuying_service_enquiries'\)\.insert\(payload\)/);
  assert.match(html, /requester_user_id:auth\.data\.user\.id/);
  assert.match(html, /async function loadMyMarketingEnquiries/);
  assert.match(html, /eq\('requester_user_id',auth\.data\.user\.id\)/);
  assert.match(html, /Service enquiry submitted successfully/);
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /revoke all on public\.urbanbuying_service_enquiries from public, anon/i);
  assert.match(migration, /grant select, insert on public\.urbanbuying_service_enquiries to authenticated/i);
  assert.match(migration, /requester_user_id = \(select auth\.uid\(\)\)/);
  assert.match(migration, /owner_user_id = \(select auth\.uid\(\)\)/);
  assert.match(migration, /for insert to authenticated/i);
  assert.match(migration, /for select to authenticated/i);
  assert.doesNotMatch(html, /service_role|SUPABASE_SERVICE_ROLE_KEY/);
});


test("Service enquiry admin inbox is hidden unless the server authorizes an allowlisted admin", () => {
  const adminFunction = readFileSync(new URL("../../supabase/functions/service-enquiry-admin/index.ts", import.meta.url), "utf8");
  const migration = readFileSync(new URL("../../supabase/migrations/20261211160000_urbanbuying_digital_service_enquiries.sql", import.meta.url), "utf8");
  assert.match(html, /id="marketingAdminInbox" hidden/);
  assert.match(html, /loadMarketingAdminInbox/);
  assert.match(html, /functions\.invoke\('service-enquiry-admin'/);
  assert.match(html, /action:'update',id:item\.id,status:select\.value/);
  assert.match(adminFunction, /auth\.getUser\(token\)/);
  assert.match(adminFunction, /from\("urbanbuying_service_admins"\)/);
  assert.match(adminFunction, /if \(!adminRow\) return respond\(req, 403/);
  assert.match(adminFunction, /const allowed = \["submitted", "reviewing", "contacted", "in_progress", "completed", "closed"\]/);
  assert.match(migration, /urbanbuying_service_admins/);
  assert.match(migration, /revoke all on public\.urbanbuying_service_admins from public, anon, authenticated/i);
});
