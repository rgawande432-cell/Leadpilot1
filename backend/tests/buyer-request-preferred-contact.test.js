import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../../supabase/migrations/20261219130000_buyer_preferred_contact_method.sql", import.meta.url), "utf8");
const edge = readFileSync(new URL("../../supabase/functions/buyer-request/index.ts", import.meta.url), "utf8");
const html = readFileSync(new URL("../../buyer-request.html", import.meta.url), "utf8");

test("legacy buyer requests receive an explicit neutral contact preference", () => {
  assert.match(migration, /add column if not exists preferred_contact_method text not null default 'no_preference'/i);
  assert.match(migration, /where preferred_contact_method is null/i);
  assert.match(migration, /alter column preferred_contact_method set not null/i);
});

test("database accepts only supported contact preference values", () => {
  assert.match(migration, /check \(preferred_contact_method in \('phone_call', 'whatsapp', 'email', 'no_preference'\)\)/i);
});

test("buyer portal offers all preference choices and defaults to no preference", () => {
  assert.match(html, /id="preferred_contact_method"/);
  assert.match(html, /value="phone_call"/);
  assert.match(html, /value="whatsapp"/);
  assert.match(html, /value="email"/);
  assert.match(html, /value="no_preference" selected/);
  assert.match(html, /preferred_contact_method:document\.getElementById\('preferred_contact_method'\)\.value/);
});

test("edge function defaults legacy callers and rejects unsupported preference values", () => {
  assert.match(edge, /clean\(payload\.preferred_contact_method, 32\) \|\| "no_preference"/);
  assert.match(edge, /new Set\(\["phone_call", "whatsapp", "email", "no_preference"\]\)/);
  assert.match(edge, /Choose phone call, WhatsApp, email or no preference/);
});

test("preference is persisted using the same deterministic dedupe key, including retries", () => {
  assert.match(edge, /from\("urbanleads_buyer_requests"\)[\s\S]*?update\(\{ preferred_contact_method: preferredContactMethod \}\)[\s\S]*?eq\("dedupe_key", dedupeKey\)/);
  assert.match(edge, /buyer contact preference persistence failed/);
  assert.match(edge, /This also updates an idempotent duplicate retry/);
});

test("contact preference is never inferred from phone or email", () => {
  assert.doesNotMatch(edge, /preferredContactMethod\s*=\s*phone/i);
  assert.doesNotMatch(edge, /preferredContactMethod\s*=\s*email/i);
  assert.match(migration, /never infer from stored contact details/i);
});
