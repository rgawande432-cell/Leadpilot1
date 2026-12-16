import test from "node:test";
import assert from "node:assert/strict";
import { matchesSearchQueryTarget } from "./query-target-policy.js";

test("matches LinkedIn post host and path", () => {
  assert.equal(matchesSearchQueryTarget("Pune need builder site:linkedin.com/posts", "https://www.linkedin.com/posts/user_need-a-builder-123"), true);
  assert.equal(matchesSearchQueryTarget("Pune need builder site:linkedin.com/posts", "https://www.linkedin.com/company/builder"), false);
});

test("matches X status and rejects profile URLs", () => {
  assert.equal(matchesSearchQueryTarget("Pune need builder site:x.com inurl:status", "https://x.com/user/status/123"), true);
  assert.equal(matchesSearchQueryTarget("Pune need builder site:x.com inurl:status", "https://x.com/user"), false);
});

test("matches Bluesky post path and rejects profile pages", () => {
  assert.equal(matchesSearchQueryTarget("Pune need RO site:bsky.app/profile inurl:post", "https://bsky.app/profile/user/post/abc"), true);
  assert.equal(matchesSearchQueryTarget("Pune need RO site:bsky.app/profile inurl:post", "https://bsky.app/profile/user"), false);
});

test("matches Quora domain without forcing an unsupported path", () => {
  assert.equal(matchesSearchQueryTarget("Pune need builder site:quora.com", "https://www.quora.com/How-do-I-find-a-builder-in-Pune"), true);
  assert.equal(matchesSearchQueryTarget("Pune need builder site:quora.com", "https://example.com/How-do-I-find-a-builder-in-Pune"), false);
});

test("rejects invalid and non-HTTPS result URLs", () => {
  assert.equal(matchesSearchQueryTarget("site:x.com inurl:status", "http://x.com/user/status/123"), false);
  assert.equal(matchesSearchQueryTarget("site:x.com inurl:status", "not-a-url"), false);
});

test("queries without host operators do not impose a host restriction", () => {
  assert.equal(matchesSearchQueryTarget("Pune looking for a contractor", "https://example.com/post/123"), true);
});

test("requires a complete path segment for site path filters", () => {
  assert.equal(matchesSearchQueryTarget("need builder site:linkedin.com/posts", "https://linkedin.com/posts/user-update"), true);
  assert.equal(matchesSearchQueryTarget("need builder site:linkedin.com/posts", "https://linkedin.com/posts-extra/user-update"), false);
  assert.equal(matchesSearchQueryTarget("need builder site:linkedin.com/posts", "https://linkedin.com/postsarchive"), false);
});

test("normalizes trailing slashes in required and candidate paths", () => {
  assert.equal(matchesSearchQueryTarget("need builder site:linkedin.com/posts/", "https://linkedin.com/posts/user-update/"), true);
  assert.equal(matchesSearchQueryTarget("need buyer site:bsky.app/profile inurl:post", "https://bsky.app/profile/user/post/abc"), true);
});
