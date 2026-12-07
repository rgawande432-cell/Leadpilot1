import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const intake = readFileSync(new URL("../../supabase/functions/submit-lead/index.ts", import.meta.url), "utf8");
const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

test("public enquiry honeypot exits without creating a lead", () => {
  const honeypot = intake.indexOf("if (String(body.website_check");
  const client = intake.indexOf("createClient(supabaseUrl");
  const insert = intake.indexOf('.from("leads").insert');
  assert.notEqual(honeypot, -1);
  assert.ok(client > honeypot, "database client is created after the honeypot check");
  assert.ok(insert > client, "lead insert only occurs after database setup");
  assert.match(intake, /return respond\(202, \{ success: true, message: "Enquiry accepted" \}\)/);
});

test("public enquiry requires explicit consent and a usable contact channel", () => {
  assert.match(intake, /const consent = body\.consent === true/);
  assert.match(intake, /if \(!consent\) return respond\(400/);
  assert.match(intake, /if \(!businessId \|\| !name \|\| !message \|\| \(!phone && !email\)\)/);
  assert.match(intake, /if \(phone && !\/\^\[\+\\d\\s\(\)-\]\{7,20\}\$\//);
  assert.match(intake, /if \(email && !\/\^\[\^\\s@\]\+@\[\^\\s@\]\+\\\.\[\^\\s@\]\+\$\//);
});

test("rate limiting hashes the business and normalized contact, not raw contact data", () => {
  assert.match(intake, /normalizePhone\(phone\) \|\| normalizeEmail\(email\)/);
  assert.match(intake, /businessId \+ ":" \+ contactKey/);
  assert.match(intake, /leadpilot_check_intake_rate/);
  assert.match(intake, /p_contact_hash: contactHash/);
  assert.match(intake, /if \(!rateAllowed\) return respond\(429/);
});

test("duplicate check is business-scoped and runs before lead insertion", () => {
  const duplicateCheck = intake.indexOf('db.rpc("leadpilot_public_enquiry_duplicate"');
  const insert = intake.indexOf('.from("leads").insert');
  assert.ok(duplicateCheck >= 0 && duplicateCheck < insert);
  assert.match(intake, /p_business_id: businessId, p_phone: phone, p_email: email/);
  assert.match(intake, /if \(duplicate\) return respond\(409, \{ success: false, duplicate: true/);
});

test("database unique-constraint races are returned as duplicate conflicts", () => {
  assert.match(intake, /if \(insertError\?\.code === "23505"\) return respond\(409, \{ success: false, duplicate: true/);
});

test("saved enquiries create owner notification and a linked follow-up reminder", () => {
  assert.match(intake, /The leads AFTER INSERT trigger already creates the owner notification/);
  assert.match(intake, /\.eq\("lead_id", lead\.id\)\.eq\("notification_type", "new_enquiry"\)/);
  assert.match(intake, /business_id: businessId,\s*lead_id: lead\.id,\s*lead_reference: lead\.id/);
  assert.match(intake, /followupScheduled: !followupError/);
});

test("CRM reads and mutations are scoped to the active business", () => {
  const leadLoad = html.indexOf("db.from('leads').select(");
  assert.ok(leadLoad >= 0);
  assert.match(html.slice(leadLoad, leadLoad + 500), /\.eq\('business_id',biz\.id\)/);
  const statusStart = html.indexOf("$('leadRows').querySelectorAll('select[data-status]')");
  const statusEnd = html.indexOf("$('leadRows').querySelectorAll('[data-copylead]')", statusStart);
  assert.ok(statusStart >= 0 && statusEnd > statusStart);
  assert.match(html.slice(statusStart, statusEnd), /\.eq\('id',id\)\.eq\('business_id',biz\.id\)/);
  const saveStart = html.indexOf("$('leadRows').querySelectorAll('[data-savelead]')");
  const saveEnd = html.indexOf("\\n}", saveStart);
  assert.ok(saveStart >= 0);
  assert.match(html.slice(saveStart, saveEnd > saveStart ? saveEnd : saveStart + 2500), /\.eq\('id',id\)\.eq\('business_id',biz\.id\)/);
});

test("public form displays server duplicate errors instead of false success", () => {
  const formStart = html.indexOf("function initPublicEnquiry()");
  const formEnd = html.indexOf("\nfunction fill()", formStart);
  assert.ok(formStart >= 0 && formEnd > formStart);
  const form = html.slice(formStart, formEnd);
  assert.match(form, /if\(!resp\.ok\)\{say\('publicEnquiryMsg',payload\.error\|\|'Could not send\. Please try again\.'\);\}/);
  assert.match(form, /else\{form\.reset\(\);say\('publicEnquiryMsg','Thank you! Your enquiry was sent successfully\.'\);\}/);
});
