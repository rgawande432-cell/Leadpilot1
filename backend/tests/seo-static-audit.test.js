import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const cwd = process.cwd();
const root = existsSync(join(cwd, "index.html")) ? cwd : join(cwd, "..");
const htmlFiles = readdirSync(root).filter((name) => name.endsWith(".html")).sort();
const sitemap = readFileSync(join(root, "sitemap.xml"), "utf8");
const robots = readFileSync(join(root, "robots.txt"), "utf8");
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
const sitemapSet = new Set(sitemapUrls);

function metaTag(html, name) {
  return (html.match(/<meta\b[^>]*>/gi) || []).find((tag) => {
    const attr = tag.match(/\bname\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    return (attr?.[1] || attr?.[2] || "").toLowerCase() === name.toLowerCase();
  }) || "";
}
function contentOf(tag) {
  const attr = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  return attr?.[1] ?? attr?.[2] ?? "";
}
function canonicalUrl(html) {
  const tag = (html.match(/<link\b[^>]*>/gi) || []).find((item) => {
    const attr = item.match(/\brel\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    return (attr?.[1] || attr?.[2] || "").toLowerCase() === "canonical";
  }) || "";
  const href = tag.match(/\bhref\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
  return href?.[1] || href?.[2] || "";
}
function titleText(html) {
  return (html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").replace(/\s+/g, " ").trim();
}
function visibleH1(html) {
  const value = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || "";
  return value.replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").trim();
}

test("every root HTML page has a title, useful description, visible H1 and unique canonical", () => {
  const canonicals = [];
  for (const file of htmlFiles) {
    const html = readFileSync(join(root, file), "utf8");
    assert.match(html, /<html\b[^>]*\blang=["'][a-z-]+["']/i, file + " must declare language");
    assert.ok(titleText(html), file + " must have a title");
    assert.ok(contentOf(metaTag(html, "description")).length >= 50, file + " must have a useful description");
    assert.ok(canonicalUrl(html), file + " must declare a canonical URL");
    assert.ok(visibleH1(html), file + " must have a visible H1");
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
    const noindex = /noindex/i.test(contentOf(metaTag(html, "robots")));
    if (noindex) assert.ok(!sitemapSet.has(canonical), file + " is noindex and must not appear in sitemap");
    else assert.ok(sitemapSet.has(canonical), file + " is indexable and must appear in sitemap");
  }
  for (const url of sitemapUrls) assert.equal(new URL(url).origin, "https://urbanbuying.com");
});

test("robots.txt advertises the canonical sitemap", () => {
  assert.match(robots, /^Sitemap:\s*https:\/\/urbanbuying\.com\/sitemap\.xml\s*$/mi);
});

test("public SEO hubs link contextually to the AI Dukaan product landing page", () => {
  for (const file of ["index.html", "local-business-marketing.html", "organic-lead-generation-for-retailers.html", "marketing-for-clothing-stores.html", "marketing-for-electronics-stores.html", "marketing-for-furniture-stores.html", "marketing-for-jewellery-stores.html"]) {
    const html = readFileSync(join(root, file), "utf8");
    assert.match(html, /href=["']\/ai-dukaan-manager-for-shops\.html["']/i, file + " must link to the public AI Dukaan landing page");
  }
  const workspace = readFileSync(join(root, "ai-dukaan-manager.html"), "utf8");
  assert.match(contentOf(metaTag(workspace, "robots")), /noindex/i);
  assert.ok(!sitemapSet.has(canonicalUrl(workspace)), "private workspace must stay out of sitemap");
});

// Keep structured-data syntax and image accessibility inside the repository-wide SEO gate.
test("JSON-LD blocks parse and every image declares alternative text", () => {
  for (const file of htmlFiles) {
    const html = readFileSync(join(root, file), "utf8");
    const blocks = [...html.matchAll(/<script[^>]*>([\s\S]*?)<[/]script>/gi)].filter((match) => match[0].includes("application/ld+json"));
    for (const [index, match] of blocks.entries()) {
      assert.doesNotThrow(() => JSON.parse(match[1]), file + " JSON-LD block " + (index + 1) + " must be valid JSON");
    }
    const images = html.match(/<img\b[^>]*>/gi) || [];
    for (const [index, image] of images.entries()) {
      assert.match(image, /\balt\s*=\s*(?:"[^"]*"|'[^']*')/i, file + " image " + (index + 1) + " must declare alt text (empty is allowed for decorative images)");
    }
  }
});

test("every indexable public page has complete Open Graph and Twitter summary metadata", () => {
  for (const file of htmlFiles) {
    const html = readFileSync(join(root, file), "utf8");
    const noindex = /noindex/i.test(contentOf(metaTag(html, "robots")));
    if (noindex) continue;
    const property = (name) => (html.match(/<meta\b[^>]*>/gi) || []).find((tag) => {
      const attr = tag.match(/\bproperty\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
      return (attr?.[1] || attr?.[2] || "").toLowerCase() === name;
    }) || "";
    assert.ok(property("og:title"), file + " must declare og:title");
    assert.ok(property("og:description"), file + " must declare og:description");
    assert.ok(property("og:url"), file + " must declare og:url");
    assert.ok(metaTag(html, "twitter:card"), file + " must declare twitter:card");
    assert.ok(metaTag(html, "twitter:title"), file + " must declare twitter:title");
    assert.ok(metaTag(html, "twitter:description"), file + " must declare twitter:description");
  }
});

test("transaction and directory pages use intent-appropriate structured data", () => {
  const buyer = readFileSync(join(root, "buyer-request.html"), "utf8");
  assert.match(buyer, /"@type"\s*:\s*"WebPage"/, "buyer request form must declare WebPage schema");
  const directory = readFileSync(join(root, "business-directory.html"), "utf8");
  assert.match(directory, /"@type"\s*:\s*"CollectionPage"/, "business directory must declare CollectionPage schema");
});

test("homepage and AI Dukaan landing page retain page-purpose schema entities", () => {
  function schemaTypes(file) {
    const html = readFileSync(join(root, file), "utf8");
    const blocks = [...html.matchAll(/<script[^>]*>([\s\S]*?)<[/]script>/gi)].filter((match) => match[0].includes("application/ld+json"));
    return blocks.flatMap((match) => {
      const parsed = JSON.parse(match[1]);
      const graph = Array.isArray(parsed["@graph"]) ? parsed["@graph"] : [parsed];
      return graph.map((item) => item["@type"]).flatMap((type) => Array.isArray(type) ? type : [type]).filter(Boolean);
    });
  }

  const homepageTypes = schemaTypes("index.html");
  assert.ok(homepageTypes.includes("Organization"), "homepage must identify the publishing organization");
  assert.ok(homepageTypes.includes("WebSite"), "homepage must describe the site entity");
  assert.ok(homepageTypes.includes("SoftwareApplication"), "homepage must identify the product entity");

  const dukaanTypes = schemaTypes("ai-dukaan-manager-for-shops.html");
  assert.ok(dukaanTypes.includes("BreadcrumbList"), "AI Dukaan landing page must expose its navigation hierarchy");
  assert.ok(dukaanTypes.includes("WebPage"), "AI Dukaan landing page must describe the page itself");
  assert.ok(dukaanTypes.includes("SoftwareApplication"), "AI Dukaan landing page must describe the shop-management product");
});
