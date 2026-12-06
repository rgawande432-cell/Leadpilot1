import test from "node:test";
import assert from "node:assert/strict";
import { isSafeRawSearchUrl } from "../../supabase/functions/leadpilot-discovery-worker/raw-search-policy.js";

test("raw search policy keeps ordinary public HTTPS research for review", () => {
  assert.equal(isSafeRawSearchUrl("https://example.com/buyer-request"), true);
  assert.equal(isSafeRawSearchUrl("https://www.linkedin.com/posts/example"), true);
});

test("raw search policy rejects insecure and malformed URLs", () => {
  assert.equal(isSafeRawSearchUrl("http://example.com"), false);
  assert.equal(isSafeRawSearchUrl("not a url"), false);
});

test("raw search policy rejects known adult-content domains and subdomains", () => {
  for (const url of [
    "https://www.youporn.com/category",
    "https://id.xhamster.com/categories",
    "https://xvideos.com/",
    "https://sub.pornhub.com/video",
  ]) assert.equal(isSafeRawSearchUrl(url), false, url);
});
