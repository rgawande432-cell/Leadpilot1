import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../../supabase/migrations/20261222180000_buyer_contact_preference_crm_propagation.sql", import.meta.url), "utf8");
const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

test("CRM lead preference is a constrained structured field with a neutral legacy default", () => {
  assert.match(migration, /add column if not exists preferred_contact_method text not null default 'no_preference'/i);
  assert.match(migration, /check \(preferred_contact_method in \('phone_call','whatsapp','email','no_preference'\)\)/i);
});

test("request preference updates synchronize matched leads transactionally", () => {
  assert.match(migration, /after update of preferred_contact_method on public\.urbanleads_buyer_requests/i);
  assert.match(migration, /update public\.leads l[\s\S]*?m\.request_id = new\.id[\s\S]*?m\.lead_id = l\.id/i);
  assert.match(migration, /for update skip locked/i);
  assert.match(migration, /v_request\.preferred_contact_method/);
});

test("CRM query, card, and CSV expose the buyer's explicit preference", () => {
  assert.match(html, /contact_verified_by,preferred_contact_method/);
  assert.match(html, /Buyer preferred contact/);
  assert.match(html, /phone_call:'Phone call',whatsapp:'WhatsApp',email:'Email',no_preference:'No preference'/);
  assert.match(html, /'Preferred contact'/);
  assert.match(html, /l\.preferred_contact_method/);
});

test("preference is not inferred from phone or email", () => {
  assert.match(migration, /No contact channel is inferred from phone\/email/i);
  assert.match(migration, /no_preference/);
});
