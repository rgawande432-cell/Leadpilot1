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

test("CRM loads and displays customer location plus recorded consent evidence", () => {
  assert.match(html, /qualification_notes,customer_location,consent_at,consent_text/);
  assert.match(html, /Customer location:<\/b> '\+esc\(l\.customer_location\)/);
  assert.match(html, /Consent:<\/b> '\+\(l\.consent_at\?/);
  assert.match(html, /View consent wording/);
  assert.match(html, /esc\(l\.consent_text\)/);
});

test("copy and CSV export preserve buyer location and consent audit fields", () => {
  assert.match(html, /Customer location: '\+\(l\.customer_location\|\|'Not provided'\)/);
  assert.match(html, /Consent wording: '\+\(l\.consent_text\|\|'Not available'\)/);
  assert.match(html, /'Customer location','Consent recorded at','Consent wording'/);
  assert.match(html, /l\.customer_location,l\.consent_at,l\.consent_text/);
});

test("buyer-request CRM records carry explicit consent and customer location", () => {
  assert.match(migration, /qualification_status,\s*qualification_notes,\s*consent_at,\s*consent_text,\s*customer_location,\s*intent_summary/i);
  assert.match(migration, /v_consent_at,\s*v_consent_text,\s*v_location/i);
});

test("CRM evidence cards remain usable in the existing mobile dashboard layout", () => {
  assert.match(html, /@media\(max-width:720px\)/);
  assert.match(html, /#dashboard \.grid\{grid-template-columns:1fr\}/);
  assert.match(html, /\.bar\{align-items:flex-start;flex-direction:column\}/);
  assert.match(html, /\.wrap\{padding:12px\}/);
});

test("public prospects are explicitly labelled research-only, never CRM leads", () => {
  const start = html.indexOf("function renderProspects()");
  const end = html.indexOf("$('refreshProspects').onclick", start);
  assert.ok(start >= 0 && end > start, "prospect renderer exists");
  const renderer = html.slice(start, end);
  assert.match(renderer, /Research candidate · '\+esc\(state\)/);
  assert.match(renderer, /Research relevance score:/);
  assert.match(renderer, /Not a CRM lead/);
  assert.match(renderer, /does not confirm a real buyer, purchase intent, or permission to contact/);
  assert.match(renderer, /It cannot be converted into a CRM enquiry from this screen/);
});

test("contact verification is not represented as buyer-intent or consent verification", () => {
  const start = html.indexOf("function renderProspects()");
  const end = html.indexOf("$('refreshProspects').onclick", start);
  const renderer = html.slice(start, end);
  assert.match(renderer, /Contact details verified/);
  assert.match(renderer, /Buyer intent and consent are still unconfirmed/);
  assert.match(renderer, /Record contact verification/);
  assert.match(renderer, /Dismiss research candidate/);
  assert.match(renderer, /does not create a CRM lead or prove consent to receive marketing/);
});
