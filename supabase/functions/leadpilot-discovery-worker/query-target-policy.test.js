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

test("rejects host suffix spoofing across approved source domains", () => {
  const cases = [
    ["site:linkedin.com/posts", "https://linkedin.com.evil.example/posts/user"],
    ["site:x.com", "https://notx.com/user/status/123"],
    ["site:bsky.app/profile", "https://bsky.app.evil.example/profile/user/post/abc"],
    ["site:quora.com", "https://fakequora.com/How-do-I-find-a-builder-in-Pune"],
    ["site:linkedin.com/posts", "https://evil-linkedin.com/posts/user"],
    ["site:x.com", "https://x.com.evil.example/user/status/123"],
  ];
  for (const [query, url] of cases) assert.equal(matchesSearchQueryTarget(query, url), false, url);
});

test("enforces path segment boundaries for approved platform lanes", () => {
  const cases = [
    ["site:linkedin.com/posts", "https://linkedin.com/posts-old/user", false],
    ["site:linkedin.com/posts", "https://linkedin.com/posts/user", true],
    ["site:bsky.app/profile", "https://bsky.app/profiles/user/post/abc", false],
    ["site:bsky.app/profile", "https://bsky.app/profile/user/post/abc", true],
    ["site:x.com inurl:status", "https://x.com/user/status-old/123", false],
    ["site:quora.com/questions", "https://quora.com/questions-old/abc", false],
    ["site:quora.com/questions", "https://quora.com/questions/abc", true],
    ["site:linkedin.com/posts", "https://linkedin.com/posts", true],
  ];
  for (const [query, url, expected] of cases) {
    assert.equal(matchesSearchQueryTarget(query, url), expected, url);
  }
});

test("rejects non-HTTPS URLs and malformed host targets", () => {
  const cases = [
    ["site:x.com", "http://x.com/user/status/123"],
    ["site:x.com", "javascript:alert(1)"],
    ["site:linkedin.com/posts", "ftp://linkedin.com/posts/user"],
    ["site:bsky.app/profile", "https://"],
  ];
  for (const [query, url] of cases) assert.equal(matchesSearchQueryTarget(query, url), false, url);
});

test("requires exact inurl path segments instead of substring matches", () => {
  const cases = [
    ["site:x.com inurl:status", "https://x.com/user/status/123", true],
    ["site:x.com inurl:status", "https://x.com/user/status-old/123", false],
    ["site:x.com inurl:status", "https://x.com/user/prestatus/123", false],
    ["site:bsky.app/profile inurl:post", "https://bsky.app/profile/user/post/abc", true],
    ["site:bsky.app/profile inurl:post", "https://bsky.app/profile/user/poster/abc", false],
    ["site:bsky.app/profile inurl:post", "https://bsky.app/profile/user/prepost/abc", false],
    ["site:linkedin.com/posts inurl:posts", "https://linkedin.com/posts/user-update", false],
    ["site:linkedin.com/posts inurl:user-update", "https://linkedin.com/posts/user-update", true],
    ["site:linkedin.com/posts inurl:company", "https://linkedin.com/posts/company-update", false],
    ["site:quora.com inurl:answer", "https://quora.com/question-slug/answer/person", true],
    ["site:quora.com inurl:answer", "https://quora.com/question-answer-guide", false],
    ["site:x.com inurl:status", "https://x.com/user/status/123/", true],
    ["site:x.com inurl:status", "https://x.com/user/status2/123", false],
    ["site:bsky.app/profile inurl:post", "https://bsky.app/profile/user/post/abc?ref=post", true],
    ["site:bsky.app/profile inurl:post", "https://bsky.app/profile/user/Post/abc", true],
    ["site:x.com inurl:status", "https://mobile.x.com/user/status/123", true],
    ["site:linkedin.com/posts", "https://sub.linkedin.com/posts/user-update", true],
    ["site:linkedin.com/posts", "https://linkedin.com.evil.test/posts/user-update", false],
    ["site:x.com", "https://evilx.com/user/status/123", false],
    ["site:bsky.app/profile", "https://bsky.app/profilex/user/post/abc", false],
  ];
  for (const [query, url, expected] of cases) {
    assert.equal(matchesSearchQueryTarget(query, url), expected, url);
  }
});
