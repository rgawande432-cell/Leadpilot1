import test from "node:test";
import assert from "node:assert/strict";
import { isSafeRawSearchUrl } from "./raw-search-policy.js";

test("allows ordinary HTTPS research URLs", () => {
  assert.equal(isSafeRawSearchUrl("https://example.com/article"), true);
});
test("rejects non-HTTPS and malformed URLs", () => {
  assert.equal(isSafeRawSearchUrl("http://example.com/article"), false);
  assert.equal(isSafeRawSearchUrl("not a URL"), false);
});
test("blocks known adult domains and their subdomains", () => {
  for (const host of ["pornhub.com", "www.pornhub.com", "sub.xvideos.com", "xnxx.com"]) {
    assert.equal(isSafeRawSearchUrl("https://" + host + "/"), false, host);
  }
});
test("does not block unrelated lookalike domains", () => {
  assert.equal(isSafeRawSearchUrl("https://notpornhub.com/"), true);
  assert.equal(isSafeRawSearchUrl("https://pornhub.example/"), true);
});
