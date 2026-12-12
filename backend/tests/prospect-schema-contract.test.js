import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../../supabase/migrations/20261207183000_urbanleads_prospect_contact_verification.sql", import.meta.url), "utf8");
const policy = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/prospect-promotion-policy.js", import.meta.url), "utf8");
const dashboard = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

test("database contact verification fields match the existing owner verification RPC contract", () => {
  for (const field of ["contact_verified_at", "contact_verification_method", "contact_verification_note"]) {
    assert.match(migration, new RegExp("\\b" + field + "\\b"));
  }
  assert.match(migration, /mark_public_prospect_contact_verified/i);
  assert.match(migration, /owner_id is distinct from auth\.uid\(\)/i);
});

test("contact verification schema does not claim to store buyer consent", () => {
  assert.doesNotMatch(migration, /consent_status|consent_captured_at|consent_evidence_url/i);
  assert.match(migration, /Does not create a CRM lead or establish buyer consent/i);
});

test("promotion gate requires consent fields not yet represented by the current contact-verification migration", () => {
  assert.match(policy, /consentStatus !== "granted"/);
  assert.match(policy, /consentCapturedAt/);
  assert.match(policy, /consentEvidenceUrl/);
  assert.match(policy, /explicit_consent_not_granted/);
});

test("dashboard explicitly distinguishes contact verification from buyer intent and consent", () => {
  assert.match(dashboard, /Buyer intent and consent are still unconfirmed/i);
  assert.match(dashboard, /does not confirm a real buyer, purchase intent, or permission to contact/i);
  assert.match(dashboard, /Not a CRM lead/i);
});

test("current review UI does not automatically promote verified prospects into CRM enquiries", () => {
  assert.match(dashboard, /cannot be converted into a CRM enquiry from this screen/i);
  assert.doesNotMatch(dashboard, /insert\(\{[^}]*leadpilot_public_prospects/i);
});
