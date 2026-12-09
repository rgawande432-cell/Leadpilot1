import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const start = html.indexOf("async function renderNotices()");
const end = html.indexOf("renderNotices();setInterval", start);
const center = html.slice(start, end < 0 ? start + 12000 : end + 100);

test("notification center loads only the active business notifications", () => {
  assert.ok(start >= 0, "notification renderer exists");
  assert.match(center, /from\('leadpilot_notifications'\)/);
  assert.match(center, /\.eq\('business_id',biz\.id\)/);
  assert.match(center, /order\('created_at',\{ascending:false\}\)/);
});

test("notification center supports unread filtering and per-item mark-read", () => {
  assert.match(center, /filter==='all'\|\|!n\.read_at/);
  assert.match(center, /data-notif-read/);
  assert.match(center, /update\(\{read_at:new Date\(\)\.toISOString\(\)\}\)/);
  assert.match(center, /\.eq\('business_id',biz\.id\)/);
});

test("bulk mark-read and clear-read operations remain business scoped", () => {
  const bulkStart = html.indexOf("$('markAllNotificationsRead').onclick");
  const clearStart = html.indexOf("$('clearReadNotifications').onclick");
  assert.ok(bulkStart >= 0 && clearStart > bulkStart);
  const actions = html.slice(bulkStart, clearStart + 1200);
  assert.match(actions, /\.eq\('business_id',biz\.id\)/);
  assert.match(actions, /\.is\('read_at',null\)/);
  assert.match(actions, /\.not\('read_at','is',null\)/);
});

test("notification center polls while the page is visible and keeps sound opt-in", () => {
  assert.match(html, /if\(document\.visibilityState!=='hidden'\)renderNotices\(\)/);
  assert.match(html, /Enable notification sound/);
  assert.match(html, /notificationSoundEnabled/);
});


test("lead notifications offer an owner-scoped action to open the linked CRM enquiry", () => {
  assert.match(center, /data-notif-lead/);
  assert.match(center, /data-lead-id/);
  assert.match(center, /update\(\{read_at:new Date\(\)\.toISOString\(\)\}\)/);
  assert.match(center, /\.eq\('id',b\.dataset\.notifLead\)\.eq\('business_id',biz\.id\)/);
  assert.match(center, /\$\('crm'\)\.scrollIntoView/);
  assert.match(center, /\[data-savelead=/);
});

test("follow-up planner loads business-owned linked lead IDs and opens the matching CRM row", () => {
  const start = html.indexOf("async function renderF()");
  const end = html.indexOf("$('followupForm').onsubmit", start);
  assert.ok(start >= 0 && end > start, "follow-up renderer exists");
  const followups = html.slice(start, end);
  assert.match(followups, /select\('id,lead_id,lead_reference,due_at,note,completed_at'\)/);
  assert.match(followups, /\.eq\('business_id',biz\.id\)/);
  assert.match(followups, /data-open-followup-lead/);
  assert.match(followups, /\[data-savelead=/);
  assert.match(followups, /\$\('crm'\)\.scrollIntoView/);
});

test("notification CRM navigation refreshes a missing lead row and reports stale enquiries", () => {
  assert.match(center, /let leadButton=document\.querySelector\('\[data-savelead=/);
  assert.match(center, /if\(!leadButton\)\{await load\(\);leadButton=document\.querySelector/);
  assert.match(center, /This enquiry is no longer available in the current CRM list/);
});


test("notification refresh is single-flight and resumes immediately when the tab becomes visible", () => {
  assert.match(html, /notificationRefreshInFlight=false;async function renderNotices\(\)\{if\(notificationRefreshInFlight\)return;notificationRefreshInFlight=true;try\{/);
  assert.match(html, /finally\{notificationRefreshInFlight=false;\}\}/);
  assert.match(html, /document\.addEventListener\('visibilitychange',\(\)=>\{if\(document\.visibilityState==='visible'\)renderNotices\(\);\}\)/);
});
