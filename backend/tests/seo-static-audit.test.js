import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Resolve the repository root from this test file, independent of the CI working directory.\nconst root = fileURLToPath(new URL("../../", import.meta.url));
const htmlFiles = readdirSync(root).filter((name) => name.endsWith(".html")).sort();
const sitemap = readFileSync(join(root, "sitemap.xml"), "utf8");
const robots = readFileSync(join(root, "robots.txt"), "utf8");
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
const sitemapSet = new Set(sitemapUrls);

function metaTag(html, name) {
  const tags = html.match(/<meta\b[^>]*>/gi) || [];
  return tags.find((tag) => new RegExp("\\bname=[\"']" + name + "[\"']", "i").test(tag)) || "";
}
function metaContent(html, name) {
  return metaTag(html, name).match(/\bcontent="([^"]*)"/i)?.[1] || "";
}
function canonicalUrl(html) {
  const tags = html.match(/<link\b[^>]*>/gi) || [];
  const tag = tags.find((item) => /\brel=["']canonical["']/i.test(item)) || "";
  return tag.match(/\bhref=["']([^"']+)["']/i)?.[1] || "";
}
function titleText(html) {
  return (html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").replace(/\s+/g, " ").trim();
}
function hasH1(html) {
  return /<h1\b[^>]*>[\s\S]*?\S[\s\S]*?<\/h1>/i.test(html);
}

test("every root HTML page has a title, description, H1, language and unique canonical", () => {
  const canonicals = [];
  for (const file of htmlFiles) {
    const html = readFileSync(join(root, file), "utf8");
    assert.match(html, /<html\b[^>]*\blang=["'][a-z-]+["']/i, file + " must declare language");
    assert.ok(titleText(html), file + " must have a title");
    assert.ok(metaContent(html, "description").length >= 50, file + " must have a useful description");
    assert.ok(canonicalUrl(html), file + " must declare a canonical URL");
    assert.ok(hasH1(html), file + " must have a visible H1");
    const canonical = new URL(canonicalUrl(html));
    assert.equal(canonical.origin, "https://urbanbuying.com", file + " canonical must use the primary HTTPS host");
    canonicals.push(canonical.href);
  }
  assert.equal(new Set(canonicals).size, canonicals.length, "canonical URLs must be unique");
});

test("sitemap includes every indexable root page and excludes noindex pages", () => {
  assert.ok(sitemapUrls.length > 0, "sitemap must contain URLs");
  assert.equal(new Set(sitemapUrls).size, sitemapUrls.length, "sitemap URLs must be unique");
  for (const file of htmlFiles) {
    const html = readFileSync(join(root, file), "utf8");
    const canonical = canonicalUrl(html);
    const noindex = /noindex/i.test(metaContent(html, "robots"));
    if (noindex) assert.ok(!sitemapSet.has(canonical), file + " is noindex and must not appear in sitemap");
    else assert.ok(sitemapSet.has(canonical), file + " is indexable and must appear in sitemap");
  }
  for (const url of sitemapUrls) assert.equal(new URL(url).origin, "https://urbanbuying.com");
});

test("robots.txt advertises the canonical sitemap", () => {
  assert.match(robots, /^Sitemap:\s*https:\/\/urbanbuying\.com\/sitemap\.xml\s*$/mi);
});
