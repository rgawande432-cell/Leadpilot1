import test from "node:test";
import assert from "node:assert/strict";
import { searchSearxngCustomerPosts, searchSearxngRawResults } from "../../supabase/functions/leadpilot-discovery-worker/searxng-adapter.js";

function response(results, status = 200, extra = {}) {
  return new Response(JSON.stringify({ results, ...extra }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

test("normalizes SearXNG results and keeps only relevant supported public customer-post URLs", async () => {
  let requested;
  const results = await searchSearxngCustomerPosts("Pune need a builder construction", "https://search.example.org", "test-token", async (url, options) => {
    requested = { url: new URL(url), options };
    return response([
      { title: "Need a home builder in Pune", url: "https://x.com/person/status/12345", content: "Looking for a builder and construction quote in Pune" },
      { title: "SEO guide", url: "https://example.org/blog/seo", content: "Guide" },
      { title: "Quora question", url: "https://www.quora.com/Where-can-I-find-a-builder-in-Pune/answer/Person", content: "Need a builder in Pune" },
      { title: "Google search", url: "https://google.com/search?q=builder" },
      { title: "Facebook post", url: "https://www.facebook.com/groups/builders/posts/12345" },
      { title: "Adult result", url: "https://xvideos.com/pune-builder", content: "builder Pune construction" }
    ]);
  });
  assert.equal(requested.url.pathname, "/search");
  assert.equal(requested.options.headers.Authorization, "Bearer test-token");
  assert.equal(requested.url.searchParams.get("format"), "json");
  assert.equal(requested.url.searchParams.get("q"), "Pune need a builder construction");
  assert.equal(requested.url.searchParams.get("safesearch"), "2");
  assert.equal(requested.url.searchParams.get("engines"), "bing,startpage");
  assert.equal(results.length, 2);
  assert.equal(results[0].provider, "searxng_self_hosted");
  assert.equal(results[0].domain, "x.com");
});

test("requires a valid HTTPS endpoint, access token, and a non-empty query", async () => {
  await assert.rejects(() => searchSearxngCustomerPosts("builder", "https://search.example.org", ""), /ACCESS_TOKEN missing/);
  await assert.rejects(() => searchSearxngCustomerPosts("", "https://search.example.org", "test-token"), /query is required/);
  await assert.rejects(() => searchSearxngCustomerPosts("builder", "http://search.example.org", "test-token"), /HTTPS/);
  await assert.rejects(() => searchSearxngCustomerPosts("builder", "https://user:pass@search.example.org", "test-token"), /HTTPS/);
});

test("reports HTTP and malformed SearXNG responses", async () => {
  await assert.rejects(() => searchSearxngCustomerPosts("builder", "https://search.example.org", "test-token", async () => response([], 503)), /HTTP 503/);
  await assert.rejects(() => searchSearxngCustomerPosts("builder", "https://search.example.org", "test-token", async () => new Response("{}", { headers: { "content-type": "application/json" } })), /missing results/);
});

test("caps long provider queries at the gateway's 450-character limit", async () => {
  let requestedQuery = "";
  let requested;
  const longQuery = "Pune " + "buyer intent ".repeat(80);
  await searchSearxngCustomerPosts(
    longQuery,
    "https://search.example.org",
    "test-token",
    async (url) => {
      requested = new URL(url);
      requestedQuery = requested.searchParams.get("q") || "";
      return response([]);
    },
  );
  assert.equal(requestedQuery.length, 450);
  assert.equal(requested.searchParams.get("safesearch"), "2");
  assert.equal(requested.searchParams.get("engines"), "bing,startpage");
});

test("raw research keeps relevant safe pages but rejects unrelated and unsafe results", async () => {
  const stats = { rawResultCount: 0, allowedPostUrlCount: 0, rejectedNonPostUrlCount: 0, missingTitleCount: 0 };
  const results = await searchSearxngRawResults(
    "Pune need a builder construction",
    "https://search.example.org",
    "test-token",
    async () => response([
      { title: "Need a home builder in Pune", url: "https://x.com/customer/status/12345", content: "Looking for a builder and construction quote in Pune" },
      { title: "Pune construction builder directory", url: "https://example.org/builders/pune", content: "Construction and builder services in Pune" },
      { title: "Unemotional definition", url: "https://www.merriam-webster.com/dictionary/unemotional", content: "Not emotional" },
      { title: "Adult result for builder Pune", url: "https://xvideos.com/pune-builder", content: "Pune builder construction" },
      { title: "Facebook group", url: "https://www.facebook.com/groups/pune/posts/123" },
      { title: "Unsafe HTTP", url: "http://example.org/insecure" }
    ]),
    stats,
  );
  assert.equal(results.length, 2);
  assert.equal(stats.rawResultCount, 6);
  assert.equal(stats.allowedPostUrlCount, 1);
  assert.equal(stats.rejectedNonPostUrlCount, 5);
  assert.equal(stats.rejectedIrrelevantCount, 1);
  assert.equal(stats.rejectedUnsafeDomainCount, 1);
  assert.equal(stats.publicPostResultCount, 1);
  assert.equal(stats.nonPostResearchResultCount, 4);
  assert.equal(stats.rejectedSocialPlatformCount, 1);
  assert.equal(results.some((item) => item.url.includes("example.org/builders/pune")), true);
  assert.equal(results.some((item) => item.url.includes("facebook.com")), false);
  assert.equal(results.some((item) => item.url.includes("xvideos.com")), false);
});


test("negative search operators do not count as relevance evidence", async () => {
  const results = await searchSearxngRawResults(
    '"Pune" site:x.com "need a builder" "construction" -jobs -hiring -tender',
    "https://search.example.org",
    "test-token",
    async () => response([
      { title: "Pune construction builder", url: "https://example.org/pune-construction", content: "Need a builder for construction in Pune" },
      { title: "Pune jobs and hiring", url: "https://example.org/pune-jobs", content: "Open jobs and hiring in Pune. Tender jobs." }
    ]),
  );
  assert.equal(results.length, 1);
  assert.equal(results[0].url, "https://example.org/pune-construction");
});


test("derives a trustworthy publication timestamp from an X snowflake post URL", async () => {
  const expected = Date.parse("2026-12-05T12:00:00.000Z");
  const snowflake = ((BigInt(expected - 1288834974657) << 22n) + 7n).toString();
  const results = await searchSearxngRawResults(
    "Pune need a builder construction",
    "https://search.example.org",
    "test-token",
    async () => response([
      { title: "Recent buyer post", url: "https://x.com/person/status/" + snowflake, content: "Looking for a builder in Pune construction" },
    ]),
  );
  assert.equal(results.length, 1);
  assert.equal(Date.parse(results[0].date), expected);
});

test("does not invent publication dates for non-X URLs or invalid X IDs", async () => {
  const results = await searchSearxngRawResults(
    "Pune need a builder construction",
    "https://search.example.org",
    "test-token",
    async () => response([
      { title: "Quora post", url: "https://www.quora.com/Where-can-I-find-a-builder-in-Pune/answer/Person", content: "Need a builder in Pune construction" },
      { title: "Invalid X ID", url: "https://x.com/person/status/12345", content: "Need a builder in Pune construction" },
    ]),
  );
  assert.equal(results.length, 2);
  assert.equal(results[0].date, "");
  assert.equal(results[1].date, "");
});


test("records the actual SearXNG engines and unresponsive-engine diagnostics", async () => {
  const stats = {};
  await searchSearxngRawResults(
    "Pune need a builder construction",
    "https://search.example.org",
    "test-token",
    async () => response([
      { title: "Pune builder construction requirement", url: "https://x.com/customer/status/12345", content: "Need a builder for construction in Pune", engine: "bing" },
      { title: "Pune construction builder listings", url: "https://example.org/pune-builders", content: "Construction builder services in Pune", engine: "startpage" }
    ], 200, { unresponsive_engines: [["yahoo", "timeout"]] }),
    stats,
  );
  assert.deepEqual(stats.enginesRequested, ["bing", "startpage"]);
  assert.equal(stats.safeSearchLevel, 2);
  assert.equal(stats.engineCounts.bing, 1);
  assert.equal(stats.engineCounts.startpage, 1);
  assert.ok(stats.unresponsiveEngines.some(value => value.includes("yahoo") && value.includes("timeout")));
});


test("records rejected result domains and engines in run diagnostics", async () => {
  const stats = {};
  const results = await searchSearxngRawResults(
    "Pune builder construction",
    "https://search.example.org",
    "test-token",
    async () => response([
      { title: "Pune", url: "https://wikipedia.org/wiki/Pune", content: "A city in Maharashtra", engine: "bing" },
      { title: "Dictionary entry", url: "https://merriam-webster.com/dictionary/builder", content: "A definition only", engine: "yahoo" },
      { title: "Pune builder construction requirement", url: "https://x.com/customer/status/12345", content: "Need a builder for construction in Pune", engine: "bing" }
    ]),
    stats,
  );
  assert.equal(results.length, 1);
  assert.equal(stats.rejectedIrrelevantCount, 2);
  assert.equal(stats.rejectedIrrelevantByDomain["wikipedia.org"], 1);
  assert.equal(stats.rejectedIrrelevantByDomain["merriam-webster.com"], 1);
  assert.equal(stats.rejectedIrrelevantByEngine.bing, 1);
  assert.equal(stats.rejectedIrrelevantByEngine.yahoo, 1);
  assert.equal(JSON.stringify(stats).includes("Dictionary entry"), false);
});


test("customer-post adapter rejects search pages and unsupported URL shapes with safe stage counters", async () => {
  const stats = {};
  const results = await searchSearxngCustomerPosts(
    "Pune need a builder construction",
    "https://search.example.org",
    "test-token",
    async () => response([
      { title: "Need a home builder in Pune", url: "https://bsky.app/profile/person.bsky.social/post/abc123", content: "Need a home builder for house construction in Pune" },
      { title: "Need a contractor in Pune", url: "https://www.quora.com/Where-can-I-find-a-builder-in-Pune/answer/Person", content: "Looking for a contractor for house construction in Pune" },
      { title: "Construction guide", url: "https://example.org/blog/pune-builder", content: "Pune builder construction guide" },
      { title: "Company profile", url: "https://www.linkedin.com/company/pune-builder/", content: "Pune builder construction services" },
      { title: "Spoofed Bluesky host", url: "https://bsky.app.example.org/profile/person/post/abc123", content: "Need a builder construction in Pune" },
      { title: "Unrelated public post", url: "https://x.com/person/status/12345", content: "I love the weather today" }
    ]),
    stats,
  );
  assert.equal(results.length, 2);
  assert.ok(results.every(item => /bsky\.app|quora\.com/.test(item.domain)));
  assert.ok(results.some(item => item.domain === "quora.com"), "www host should normalize to its canonical domain");
  assert.ok(results.every(item => !item.domain.startsWith("www.")));
  assert.equal(stats.rawResultCount, 6);
  assert.equal(stats.allowedPostUrlCount, 2);
  assert.equal(stats.rejectedNonPostUrlCount, 3);
  assert.equal(stats.rejectedIrrelevantCount, 1);
  assert.equal(JSON.stringify(stats).includes("Need a home builder"), false);
});


test("customer-post stage counters are grouped by engine without storing query text or URLs", async () => {
  const stats = {};
  await searchSearxngCustomerPosts(
    "Pune need a builder construction",
    "https://search.example.org",
    "test-token",
    async () => response([
      { engine: "bing", title: "Need a builder in Pune", url: "https://bsky.app/profile/p.bsky.social/post/abc", content: "Need a builder for construction in Pune" },
      { engine: "startpage", title: "Pune construction guide", url: "https://example.org/blog/pune", content: "Pune construction guide and builder overview" },
      { engine: "bing", title: "", url: "https://x.com/person/status/12345", content: "Need a builder for construction in Pune" },
      { engine: "startpage", title: "Pune builder", url: "https://bsky.app.example.org/profile/p/post/abc", content: "Need a builder construction in Pune" }
    ]),
    stats,
  );
  assert.equal(stats.publicPostStageCountsByEngine.bing.raw_result, 2);
  assert.equal(stats.publicPostStageCountsByEngine.bing.approved_post_url, 1);
  assert.equal(stats.publicPostStageCountsByEngine.bing.missing_title, 1);
  assert.equal(stats.publicPostStageCountsByEngine.startpage.raw_result, 2);
  assert.equal(stats.publicPostStageCountsByEngine.startpage.unsupported_or_unsafe_post_url, 2);
  const serialized = JSON.stringify(stats);
  assert.equal(serialized.includes("Pune need a builder"), false);
  assert.equal(serialized.includes("https://"), false);
});
