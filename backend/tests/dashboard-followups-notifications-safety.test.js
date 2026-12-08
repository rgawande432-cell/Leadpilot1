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
