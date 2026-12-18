import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dashboard = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const migration = readFileSync(new URL("../../supabase/migrations/20261206120000_urbanleads_configurable_discovery_cadence.sql", import.meta.url), "utf8");

test("dashboard exposes a bounded per-business scan cadence in minutes", () => {
  assert.match(dashboard, /id="aiScanInterval" type="number" min="5" max="1440" step="5"/);
  assert.match(dashboard, /scan_interval_minutes:Math\.min\(1440,Math\.max\(5,Number\(\$\('aiScanInterval'\)\.value\)\|\|5\)\)/);
});

test("existing hour-based cadence is preserved during migration backfill", () => {
  assert.match(migration, /coalesce\(scan_interval_hours, 1\) \* 60/);
  assert.match(migration, /scan_interval_minutes between 5 and 1440/);
});

test("scheduler uses each business minute cadence and remains service-role only", () => {
  assert.match(migration, /make_interval\(mins => c\.scan_interval_minutes\)/);
  assert.match(migration, /revoke all on function public\.enqueue_due_discovery_scans\(\) from public, anon, authenticated/);
  assert.match(migration, /grant execute on function public\.enqueue_due_discovery_scans\(\) to service_role/);
});


test("active discovery configurations and new activations default to five minutes", () => {
  const fiveMinuteMigration = readFileSync(new URL("../../supabase/migrations/20261218160000_default_active_discovery_to_five_minutes.sql", import.meta.url), "utf8");
  assert.match(fiveMinuteMigration, /alter column scan_interval_minutes set default 5/);
  assert.match(fiveMinuteMigration, /where status = 'active'/);
  assert.match(fiveMinuteMigration, /scan_interval_minutes is distinct from 5/);
  assert.match(dashboard, /id="aiScanInterval" type="number" min="5" max="1440" step="5" value="5"/);
});


test("owner UI explains pipe-separated multi-city discovery areas", () => {
  assert.match(dashboard, /Discovery target area\(s\)/);
  assert.match(dashboard, /Pune, Maharashtra \| Mumbai, Maharashtra/);
  const locationPolicy = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/location-evidence-policy.js", import.meta.url), "utf8");
  const queryBuilder = readFileSync(new URL("../../supabase/functions/leadpilot-discovery-worker/query-builder.js", import.meta.url), "utf8");
  assert.match(locationPolicy, /split\(\/\[;\|\]\//);
  assert.match(queryBuilder, /split\(\/\[;\|\]\//);
});
