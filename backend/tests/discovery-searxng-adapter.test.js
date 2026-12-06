import test from "node:test";
import assert from "node:assert/strict";
import { searchSearxngCustomerPosts, searchSearxngRawResults } from "../../supabase/functions/leadpilot-discovery-worker/searxng-adapter.js";

function response(results, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => ({ results }) };
}

test("normalizes SearXNG results and keeps only supported public customer-post URLs", async () => {
  let requested;
  const results = await searchSearxngCustomerPosts("need a builder Pune", "https://search.example.org", "test-token", async (url, options) => {
    requested = { url: new URL(url), options };
    return response([
      { title: "Need a home builder", url: "https://x.com/person/status/12345", content: "Looking for a trusted builder in Pune" },
      { title: "SEO guide", url: "https://example.org/blog/seo", content: "Guide" },
      { title: "Quora question", url: "https://www.quora.com/Where-can-I-find-a-builder-in-Pune/answer/Person", content: "Any recommendations?" },
      { title: "Google search", url: "https://google.com/search?q=builder" },
      { title: "Facebook post", url: "https://www.facebook.com/groups/builders/posts/12345" },
      { title: "Instagram reel", url: "https://www.instagram.com/reel/ABC123/" }
    ]);
  });
  assert.equal(requested.url.pathname, "/search");
  assert.equal(requested.options.headers.Authorization, "Bearer test-token");
  assert.equal(requested.url.searchParams.get("format"), "json");
  assert.equal(requested.url.searchParams.get("q"), "need a builder Pune");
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
  await assert.rejects(() => searchSearxngCustomerPosts("builder", "https://search.example.org", "test-token", async () => ({ ok: true, json: async () => ({}) })), /missing results/);
});


test("reports raw engine results separately from approved public-post URLs", async () => {
  const stats = { rawResultCount: 0, allowedPostUrlCount: 0, rejectedNonPostUrlCount: 0, missingTitleCount: 0 };
  const results = await searchSearxngCustomerPosts(
    "Pune need a builder",
    "https://search.example.org",
    "test-token",
    async () => response([
      { title: "Buyer post", url: "https://x.com/person/status/12345", content: "Need a builder" },
      { title: "Generic article", url: "https://example.org/article" },
      { title: "Directory", url: "https://example.org/directory" },
      { title: "", url: "https://www.quora.com/Where-can-I-find-a-builder/answer/Person" },
      { title: "Malformed URL", url: "not-a-url" },
    ]),
    stats,
  );
  assert.equal(stats.rawResultCount, 5);
  assert.equal(stats.allowedPostUrlCount, 2);
  assert.equal(stats.rejectedNonPostUrlCount, 3);
  assert.equal(stats.missingTitleCount, 1);
  assert.equal(results.length, 1);
});

test("caps long provider queries at the gateway's 450-character limit", async () => {
  let requestedQuery = "";
  const longQuery = "Pune " + "buyer intent ".repeat(80);
  await searchSearxngCustomerPosts(
    longQuery,
    "https://search.example.org",
    "test-token",
    async (url) => {
      requestedQuery = new URL(url).searchParams.get("q") || "";
      return response([]);
    },
  );
  assert.equal(requestedQuery.length, 450);
});


test("raw research adapter preserves safe public web results without promoting them to buyer posts", async () => {
  const stats = { rawResultCount: 0, allowedPostUrlCount: 0, rejectedNonPostUrlCount: 0, missingTitleCount: 0 };
  const results = await searchSearxngRawResults(
    "Pune need a builder",
    "https://search.example.org",
    "test-token",
    async () => response([
      { title: "Buyer post", url: "https://x.com/person/status/12345", content: "Need a builder in Pune" },
      { title: "Local directory", url: "https://example.org/builders/pune", content: "Builder listings" },
      { title: "News article", url: "https://example.org/news/building-market", content: "Market report" },
      { title: "Facebook group", url: "https://www.facebook.com/groups/pune/posts/123" },
      { title: "Unsafe HTTP", url: "http://example.org/insecure" },
    ]),
    stats,
  );
  assert.equal(results.length, 3);
  assert.equal(stats.rawResultCount, 5);
  assert.equal(stats.allowedPostUrlCount, 1);
  assert.equal(stats.rejectedNonPostUrlCount, 4);
  assert.equal(results.some((item) => item.url.includes("example.org/builders/pune")), true);
  assert.equal(results.some((item) => item.url.includes("facebook.com")), false);
});

test("derives a trustworthy publication timestamp from an X snowflake post URL", async () => {
  const expected = Date.parse("2026-12-05T12:00:00.000Z");
  const snowflake = ((BigInt(expected - 1288834974657) << 22n) + 7n).toString();
  const results = await searchSearxngRawResults(
    "Pune need a builder",
    "https://search.example.org",
    "test-token",
    async () => response([
      { title: "Recent buyer post", url: "https://x.com/person/status/" + snowflake, content: "Looking for a builder in Pune" },
    ]),
  );
  assert.equal(results.length, 1);
  assert.equal(Date.parse(results[0].date), expected);
});

test("does not invent publication dates for non-X URLs or invalid X IDs", async () => {
  const results = await searchSearxngRawResults(
    "Pune need a builder",
    "https://search.example.org",
    "test-token",
    async () => response([
      { title: "Quora post", url: "https://www.quora.com/Where-can-I-find-a-builder/answer/Person" },
      { title: "Invalid X ID", url: "https://x.com/person/status/12345" },
    ]),
  );
  assert.equal(results.length, 2);
  assert.equal(results[0].date, "");
  assert.equal(results[1].date, "");
});
