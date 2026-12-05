import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../../supabase/migrations/20261205140000_urbanleads_growth_experiment_worker_grants.sql", import.meta.url), "utf8");
const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

test("dashboard can read owner-scoped growth records and worker can save experiment drafts", () => {
  assert.match(migration, /GRANT SELECT ON TABLE[\s\S]*leadpilot_growth_opportunities[\s\S]*leadpilot_growth_experiments[\s\S]*TO authenticated/i);
  assert.match(migration, /GRANT SELECT, INSERT ON TABLE[\s\S]*leadpilot_growth_experiments[\s\S]*TO service_role/i);
  assert.doesNotMatch(migration, /GRANT ALL|TO anon/i);
});


test("post-migration verification checks least-privilege grants and owner RLS", () => {
  const verification = readFileSync(new URL("../../supabase/verification/verify_growth_experiment_permissions.sql", import.meta.url), "utf8");
  assert.match(verification, /has_table_privilege\('authenticated',[\s\S]*leadpilot_growth_opportunities[\s\S]*SELECT/i);
  assert.match(verification, /has_table_privilege\('service_role',[\s\S]*leadpilot_growth_experiments[\s\S]*INSERT/i);
  assert.match(verification, /has_table_privilege\('anon',[\s\S]*SELECT/i);
  assert.match(verification, /leadpilot_growth_opportunities_owner_select/);
  assert.match(verification, /leadpilot_growth_experiments_owner_select/);
});


test("dashboard explains the known pending permission state without implying data loss", () => {
  assert.match(html, /Opportunity Radar access is awaiting a database permission update/);
  assert.match(html, /Growth experiment access is awaiting a database permission update/);
  assert.match(html, /Your saved business data is safe/);
});
