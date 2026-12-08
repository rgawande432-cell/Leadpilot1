import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const migration = readFileSync(new URL("../../supabase/migrations/20261206120000_urbanleads_buyer_request_rate_limit_lock.sql", import.meta.url), "utf8");

test("buyer-request CRM conversion creates a future owner follow-up", () => {
  assert.match(migration, /insert into public\.leadpilot_followups/i);
  assert.match(migration, /business_id,\s*lead_id,\s*lead_reference,\s*due_at,\s*note/i);
  assert.match(migration, /now\(\) \+ interval '24 hours'/i);
  assert.match(migration, /never contact the buyer automatically/i);
});

test("marking a CRM lead Won or Lost completes its open follow-ups", () => {
  const start = html.indexOf("$('leadRows').querySelectorAll('select[data-status]')");
  const end = html.indexOf("$('leadRows').querySelectorAll('[data-copylead]')", start);
  assert.ok(start >= 0 && end > start, "CRM status handler exists");
  const handler = html.slice(start, end);
  assert.match(handler, /status==='Won'\|\|status==='Lost'/);
  assert.match(handler, /from\('leadpilot_followups'\)/);
  assert.match(handler, /update\(\{completed_at:closedAt\}\)/);
  assert.match(handler, /\.eq\('business_id',biz\.id\)/);
  assert.match(handler, /\.eq\('lead_id',id\)/);
  assert.match(handler, /\.is\('completed_at',null\)/);
});

test("closing a lead reports follow-up errors without undoing the saved lead status", () => {
  const start = html.indexOf("$('leadRows').querySelectorAll('select[data-status]')");
  const end = html.indexOf("$('leadRows').querySelectorAll('[data-copylead]')", start);
  const handler = html.slice(start, end);
  assert.match(handler, /Lead status saved, but its open follow-up could not be closed/);
  assert.match(handler, /load\(\)/);
});

test("CRM navigation target points to the customer enquiry panel, not the intent radar form", () => {
  assert.match(html, /<div class="panel" id="crm">\s*<div class="bar"><h3>Customer enquiries<\/h3>/);
  assert.doesNotMatch(html, /class="grid" id="crm"/);
});

test("manual follow-up planner can link a reminder to an active business CRM lead", () => {
  assert.match(html, /<select name="lead_id" id="followupLeadSelect">/);
  assert.match(html, /leadSelect\.innerHTML=.*ls\.map\(l=>/);
  assert.match(html, /linkedLead=leadId\?ls\.find\(l=>l\.id===leadId\):null/);
  assert.match(html, /lead_id:linkedLead\?\.id\|\|null/);
  assert.match(html, /\.eq\('business_id',biz\.id\)/);
});
