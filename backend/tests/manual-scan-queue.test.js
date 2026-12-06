import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");

test("manual discovery action queues work for the scheduled buyer-post worker", () => {
  const start = html.indexOf("$('queueDiscoveryScan').onclick=");
  assert.notEqual(start, -1, "manual scan button handler must exist");
  const end = html.indexOf("$('aiActivateBtn').onclick=", start);
  assert.ok(end > start, "manual scan handler must end before activation handler");
  const handler = html.slice(start, end);
  assert.match(handler, /db\.rpc\('enqueue_discovery_scan'/);
  assert.match(handler, /scheduled background worker will process it/);
  assert.doesNotMatch(handler, /functions\.invoke\(['"]process-discovery-scan/);
});

test("dashboard labels all-time counters as historical totals", () => {
  assert.match(html, /Failed jobs \(all-time history\)/);
  assert.match(html, /Completed runs \(all-time\)/);
  assert.match(html, /Historical failed-job totals include older provider errors/);
});
