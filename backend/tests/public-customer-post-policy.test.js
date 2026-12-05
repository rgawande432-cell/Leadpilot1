import test from "node:test";
import assert from "node:assert/strict";
import { isPublicCustomerPostUrl } from "../../supabase/functions/leadpilot-discovery-worker/public-customer-post-policy.js";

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
    "https://x.com/example",
    "https://bsky.app/profile/example.bsky.social",
    "http://x.com/example/status/123",
    "javascript:alert(1)",
    "not-a-url",
  ];
  for (const url of blocked) assert.equal(isPublicCustomerPostUrl(url), false, url);
});
