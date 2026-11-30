import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../../index.html", import.meta.url), "utf8");

test("business onboarding requires core context and keeps website optional", () => {
  for (const field of ["name", "business_type", "niche", "location", "services"]) {
    const input = new RegExp(`name="${field}"[^>]*required`);
    assert.match(html, input, `${field} should be required for business-specific discovery`);
  }
  assert.match(html, /Website is optional/i);
  assert.match(html, /name="website"[^>]*type="url"/);
});

test("new profile auto-creates discovery config and starts first scan", () => {
  assert.match(html, /if\(!prior\)\s*\{[\s\S]*?upsert\(autoCfg/);
  assert.match(html, /goal:suggested,area:biz\.location\|\|'Local area',status:'active'/);
  assert.match(html, /firstScanButton\.click\(\)/);
});

test("existing discovery config is preserved", () => {
  assert.match(html, /if\(!prior\)\s*\{/);
  assert.match(html, /statusRender\(prior\)/);
});
