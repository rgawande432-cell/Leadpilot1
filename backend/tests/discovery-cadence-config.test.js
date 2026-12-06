import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const dashboard = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const migration = readFileSync(new URL("../../supabase/migrations/20261206120000_urbanleads_configurable_discovery_cadence.sql", import.meta.url), "utf8");

test("dashboard exposes a bounded per-business scan cadence in minutes", () => {
  assert.match(dashboard, /id="aiScanInterval" type="number" min="5" max="1440" step="5"/);
  assert.match(dashboard, /scan_interval_minutes:Math\.min\(1440,Math\.max\(5,Number\(\$\('aiScanInterval'\)\.value\)\|\|60\)\)/);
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
