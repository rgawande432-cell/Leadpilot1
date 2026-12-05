import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../../supabase/migrations/20261205140000_urbanleads_growth_experiment_worker_grants.sql", import.meta.url), "utf8");

test("scheduled worker receives only the table privileges needed for growth experiment drafts", () => {
  assert.match(migration, /GRANT SELECT, INSERT ON TABLE public\.leadpilot_growth_experiments TO service_role/i);
  assert.doesNotMatch(migration, /GRANT ALL|TO anon|TO authenticated/i);
});
