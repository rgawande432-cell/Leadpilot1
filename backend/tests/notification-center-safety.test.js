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
