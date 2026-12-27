import test from "node:test";
import assert from "node:assert/strict";
import { isPublicCustomerPostUrl, canonicalizePublicPostUrl, publicPostDedupeKey } from "../../supabase/functions/leadpilot-discovery-worker/public-customer-post-policy.js";

test("allows only HTTPS public posts from currently approved sources", () => {
  const allowed = [
    "https://bsky.app/profile/example.bsky.social/post/abc123",
    "https://www.linkedin.com/posts/example_buyer-request-123",
    "https://x.com/example/status/123456789",
    "https://twitter.com/example/status/123456789",
    "https://www.quora.com/Where-can-I-find-a-builder-in-Pune/answer/LocalExpert",
  ];
  for (const url of allowed) assert.equal(isPublicCustomerPostUrl(url), true, url);
});

test("rejects Reddit and deferred Facebook/Instagram sources", () => {
  const blocked = [
    "https://www.reddit.com/r/pune/comments/abc/builder_recommendation/",
    "https://www.facebook.com/groups/pune/posts/123/",
    "https://www.instagram.com/p/ABC123/",
  ];
  for (const url of blocked) assert.equal(isPublicCustomerPostUrl(url), false, url);
});

test("rejects non-post pages, unsafe schemes, and malformed URLs", () => {
  const blocked = [
    "https://www.linkedin.com/company/example/",
    "https://www.linkedin.com/in/example-buyer/",
    "https://www.linkedin.com/search/results/people/?keywords=property%20buyer",
    "https://www.magicbricks.com/property-for-sale/residential-real-estate",
    "https://www.99acres.com/search/property/buy/pune",
    "https://www.nobroker.in/property/sale/pune",
    "https://www.squareyards.com/sale/property-for-sale-in-pune",
    "https://www.goelgangadevelopments.com/projects/pune",
    "https://x.com/example",
    "https://bsky.app/profile/example.bsky.social",
    "http://x.com/example/status/123",
    "javascript:alert(1)",
    "not-a-url",
  ];
  for (const url of blocked) assert.equal(isPublicCustomerPostUrl(url), false, url);
});

test("canonical URL removes tracking parameters and fragments", () => {
  const input = "https://www.x.com/example/status/123456789/?utm_source=feed&fbclid=tracking#reply";
  assert.equal(canonicalizePublicPostUrl(input), "https://x.com/example/status/123456789");
});

test("canonical URL preserves meaningful post identifiers", () => {
  const input = "https://www.facebook.com/groups/pune/permalink.php?story_fbid=456&id=123&utm_campaign=test";
  assert.equal(canonicalizePublicPostUrl(input), null);
  const post = "https://www.quora.com/Where-can-I-find-a-builder-in-Pune/answer/LocalExpert?utm_medium=social";
  assert.equal(canonicalizePublicPostUrl(post), "https://quora.com/Where-can-I-find-a-builder-in-Pune/answer/LocalExpert");
});

test("canonical URL rejects pages outside the approved public-post policy", () => {
  assert.equal(canonicalizePublicPostUrl("https://example.com/post/123?utm_source=x"), null);
  assert.equal(canonicalizePublicPostUrl("http://x.com/example/status/123"), null);
});

test("cross-run dedupe identity is stable when a post title changes", () => {
  const first = publicPostDedupeKey("https://x.com/example/status/123456789?utm_source=feed");
  const later = publicPostDedupeKey("https://www.x.com/example/status/123456789#conversation");
  assert.equal(first, later);
  assert.equal(first, "https://x.com/example/status/123456789");
});

test("cross-run dedupe identity rejects non-approved URLs", () => {
  assert.equal(publicPostDedupeKey("https://example.com/blog/industrial-valves"), null);
});
