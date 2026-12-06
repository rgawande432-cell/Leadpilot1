import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../../buyer-request.html", import.meta.url), "utf8");
const sitemap = readFileSync(new URL("../../sitemap.xml", import.meta.url), "utf8");

test("buyer request page exposes canonical WebPage structured data", () => {
  assert.match(page, /<link[^>]+rel=["']canonical["'][^>]+href=["']https:\/\/urbanbuying\.com\/buyer-request\.html["']/i);
  assert.match(page, /"@type":\s*"WebPage"/);
  assert.match(page, /"name":\s*"UrbanLeads by UrbanBuying"/);
  assert.match(sitemap, /buyer-request\.html<\/loc><lastmod>2026-12-07<\/lastmod>/);
});
