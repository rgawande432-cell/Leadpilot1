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

test("Raw Searches stays collapsed by default and expands only on owner action", () => {
  assert.match(html, /id="toggleRawSearches" type="button" aria-expanded="false"/);
  assert.match(html, /id="rawSearchesPanel" class="hidden"/);
  assert.match(html, /panel\.classList\.toggle\('hidden',!opening\)/);
  assert.match(html, /if\(opening\)await loadRawSearches\(\)/);
});

test("Raw search cards are compact and keep long evidence inside an optional disclosure", () => {
  assert.match(html, /\.limit\(20\);[\s\S]*?Raw search records are temporarily unavailable/);
  assert.match(html, /raw-result-card/);
  assert.match(html, /<details><summary>View raw evidence<\/summary>/);
  assert.match(html, /snippet\.length>420/);
  assert.doesNotMatch(html, /<p>'\+esc\(r\.snippet\|\|'No snippet available'\)\+'<\/p>/);
});

test("Raw Searches does not load automatically when the business dashboard opens", () => {
  const start = html.indexOf("async function load(){");
  const end = html.indexOf("const q=await db.from('leads').select(", start);
  assert.ok(start >= 0 && end > start, "dashboard loader exists");
  const loader = html.slice(start, end);
  assert.doesNotMatch(loader, /loadRawSearches\(\)/);
  assert.match(html, /if\(opening\)await loadRawSearches\(\)/);
});

test("Demand Intelligence keeps evidence candidates collapsed and limits visible items", () => {
  assert.match(html, /<details class="stat"><summary>View '\+report\.candidates\.length\+' evidence candidates \(showing up to 5\)<\/summary>/);
  assert.match(html, /report\.candidates\.slice\(0,5\)/);
  assert.match(html, /Research candidate only\. It is not a CRM enquiry/);
  assert.doesNotMatch(html, /<small>Query: '\+esc\(x\.query\|\|'Not recorded'\)\+'<\/small>/);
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


test("follow-up form blocks rapid duplicate submissions and always restores the submit control", () => {
  assert.match(html, /let followupSaving=false;\$\('followupForm'\)\.onsubmit=async e=>\{e\.preventDefault\(\);if\(followupSaving\)return;const form=e\.currentTarget,submit=form\.querySelector\('button\[type=submit\]'\);followupSaving=true/);
  assert.match(html, /finally\{followupSaving=false;if\(submit\)\{submit\.disabled=false;submit\.textContent='Save reminder';\}\}\};/);
  assert.match(html, /submit\.disabled=true;submit\.textContent='Saving…'/);
});


test("mobile dashboard navigation stays in a touch-friendly horizontal strip", () => {
  assert.match(html, /@media\(max-width:720px\)\{#dashboardNav\{[^}]*overflow-x:auto!important/);
  assert.match(html, /#dashboardNav \.btn\{[^}]*min-height:44px/);
  assert.match(html, /#dashboard input,#dashboard select,#dashboard textarea\{font-size:16px\}/);
});

test("CRM progressively renders enquiries in batches and resets pagination on filtering", () => {
  assert.match(html, /let leadVisibleCount=10;function renderLeadRows\(\)/);
  assert.match(html, /filtered\.slice\(0,leadVisibleCount\)/);
  assert.match(html, /Load 10 more enquiries/);
  assert.match(html, /leadVisibleCount\+=10;renderLeadRows\(\)/);
  assert.ok(html.includes("$('leadSearch').oninput=()=>{leadVisibleCount=10;renderLeadRows();}"));
  assert.ok(html.includes("$('leadStatusFilter').onchange=()=>{leadVisibleCount=10;renderLeadRows();}"));
});
