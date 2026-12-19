import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../../supabase/migrations/20261219100000_buyer_request_lead_contact_verification.sql", import.meta.url), "utf8");

test("buyer-request verification is owner-authenticated and source-scoped", () => {
  assert.match(migration, /if auth\.uid\(\) is null then[\s\S]*?Authentication required/i);
  assert.match(migration, /source = 'UrbanLeads Buyer Request'/);
  assert.match(migration, /owner_user_id[\s\S]*?is distinct from auth\.uid\(\)/i);
});

test("verification requires consent, supported method and an evidence note", () => {
  assert.match(migration, /p_method not in \('phone_call','email_reply','customer_form','other'\)/);
  assert.match(migration, /length\(btrim\(p_note\)\) < 10/);
  assert.match(migration, /v_lead\.consent_at is null[\s\S]*?consent_text/i);
});

test("verification audit fields reject direct authenticated updates", () => {
  assert.match(migration, /create or replace function public\.guard_buyer_request_contact_verification_fields\(\)/);
  assert.match(migration, /before update of contact_verified_at, contact_verification_method, contact_verification_note, contact_verified_by/i);
  assert.match(migration, /current_user <> 'postgres'/);
  assert.match(migration, /Contact verification fields can only be changed through the owner verification workflow/);
});

test("privileged implementation stays in private schema behind an invoker RPC", () => {
  assert.match(migration, /create schema if not exists private/i);
  assert.match(migration, /create or replace function private\.mark_buyer_request_lead_contact_verified/i);
  assert.match(migration, /private\.mark_buyer_request_lead_contact_verified\(uuid,text,text\) owner to postgres/i);
  assert.match(migration, /create or replace function public\.mark_buyer_request_lead_contact_verified[\s\S]*?security invoker[\s\S]*?select private\.mark_buyer_request_lead_contact_verified/i);
  assert.match(migration, /revoke all on schema private from public, anon/i);
  assert.match(migration, /grant usage on schema private to authenticated/i);
});

test("public and anonymous roles cannot invoke verification", () => {
  assert.match(migration, /revoke all on function public\.mark_buyer_request_lead_contact_verified\(uuid,text,text\) from public/i);
  assert.match(migration, /revoke all on function public\.mark_buyer_request_lead_contact_verified\(uuid,text,text\) from anon/i);
  assert.match(migration, /grant execute on function public\.mark_buyer_request_lead_contact_verified\(uuid,text,text\) to authenticated/i);
});

test("verification is auditable and explicitly not represented as OTP", () => {
  assert.match(migration, /contact_verified_at/);
  assert.match(migration, /contact_verification_method/);
  assert.match(migration, /contact_verification_note/);
  assert.match(migration, /contact_verified_by/);
  assert.match(migration, /Not OTP verification/i);
});

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

test("CRM loads and displays owner verification state for buyer-request leads", () => {
  assert.match(html, /contact_verified_at,contact_verification_method,contact_verification_note,contact_verified_by/);
  assert.match(html, /Contact not verified/);
  assert.match(html, /Owner-verified/);
  assert.match(html, /data-verify-contact/);
  assert.match(html, /mark_buyer_request_lead_contact_verified/);
  assert.match(html, /Verification evidence \(10–500 characters\)/);
});

test("dashboard separates consented buyer requests from owner-verified contacts", () => {
  assert.match(html, /Consented buyer requests/);
  assert.match(html, /Awaiting owner contact verification/);
  assert.match(html, /Owner-verified buyer contacts/);
  assert.match(html, /l\.source==='UrbanLeads Buyer Request'&&l\.consent_at/);
  assert.match(html, /l\.contact_verified_at&&l\.contact_verification_method&&l\.contact_verification_note&&l\.contact_verified_by/);
  assert.match(html, /not OTP or purchase reconfirmation/i);
});
