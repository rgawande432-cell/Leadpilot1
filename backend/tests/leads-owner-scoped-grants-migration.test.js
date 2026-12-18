import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../../supabase/migrations/20261209120000_urbanleads_restore_owner_scoped_leads_crud_grants.sql", import.meta.url), "utf8");

test("CRM grants migration refuses to proceed unless leads RLS is enabled", () => {
  assert.match(migration, /c\.relrowsecurity/);
  assert.match(migration, /Refusing to grant CRM access: public\.leads must have RLS enabled/);
});

test("migration validates separate owner-scoped SELECT INSERT UPDATE DELETE policies", () => {
  for (const command of ["SELECT", "INSERT", "UPDATE", "DELETE"]) assert.ok(migration.includes("'" + command + "'"));
  assert.match(migration, /p\.polcmd = required\.policy_command/);
  assert.match(migration, /authenticated/);
  assert.match(migration, /auth\.uid\(\)/);
  assert.match(migration, /owner_user_id/);
  assert.match(migration, /polwithcheck/);
});

test("only authenticated receives CRUD grants and anonymous access remains revoked", () => {
  assert.match(migration, /GRANT SELECT, INSERT, UPDATE, DELETE\s+ON TABLE public\.leads\s+TO authenticated/);
  assert.match(migration, /Anonymous CRM table access must remain revoked/);
  assert.doesNotMatch(migration, /GRANT[^;]+TO anon/i);
  assert.doesNotMatch(migration, /DISABLE ROW LEVEL SECURITY/i);
});
