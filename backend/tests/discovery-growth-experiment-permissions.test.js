import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../../supabase/migrations/20261205140000_urbanleads_growth_experiment_worker_grants.sql", import.meta.url), "utf8");

test("dashboard can read owner-scoped growth records and worker can save experiment drafts", () => {
  assert.match(migration, /GRANT SELECT ON TABLE[\s\S]*leadpilot_growth_opportunities[\s\S]*leadpilot_growth_experiments[\s\S]*TO authenticated/i);
  assert.match(migration, /GRANT SELECT, INSERT ON TABLE[\s\S]*leadpilot_growth_experiments[\s\S]*TO service_role/i);
  assert.doesNotMatch(migration, /GRANT ALL|TO anon/i);
});
