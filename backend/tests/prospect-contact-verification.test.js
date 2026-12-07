import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../../supabase/migrations/20261207183000_urbanleads_prospect_contact_verification.sql", import.meta.url), "utf8");
const dashboard = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

test("contact verification RPC is owner scoped and requires an authenticated user", () => {
  assert.match(migration, /if auth\\.uid\\(\\) is null then raise exception 'Authentication required'/i);
  assert.match(migration, /owner_id is distinct from auth\\.uid\\(\\)/i);
  assert.match(migration, /for update/i);
});

test("contact verification requires a supported method and evidence note", () => {
  assert.match(migration, /p_method is null or p_method not in/i);
  assert.match(migration, /length\\(btrim\\(p_note\\)\\) < 10/i);
  assert.match(migration, /length\\(p_note\\) > 500/i);
});

test("contact verification does not promote public prospects into CRM leads", () => {
  assert.doesNotMatch(migration, /insert\\s+into\\s+public\\.leads/i);
  assert.match(migration, /Does not create a CRM lead or establish buyer consent/i);
});

test("dashboard uses the audited RPC instead of directly changing contact_verified status", () => {
  assert.match(dashboard, /mark_public_prospect_contact_verified/);
  assert.doesNotMatch(dashboard, /update\\(\\{status:'contact_verified'\\}\\)/);
});

test("contact verification rejects null method and null evidence", () => {
  assert.match(migration, /p_method is null or p_method not in/i);
  assert.match(migration, /p_note is null or length\\(btrim\\(p_note\\)\\) < 10/i);
});
