import test from "node:test";
import assert from "node:assert/strict";
import { isSafeRawSearchUrl } from "./raw-search-policy.js";

test("allows ordinary public HTTPS research URLs", () => {
  assert.equal(isSafeRawSearchUrl("https://example.org/research"), true);
});

test("rejects non-HTTPS, malformed and credential-bearing URLs", () => {
  assert.equal(isSafeRawSearchUrl("http://example.org/research"), false);
  assert.equal(isSafeRawSearchUrl("https://user:password@example.org/research"), false);
  assert.equal(isSafeRawSearchUrl("not a URL"), false);
});

test("rejects known adult domains and their subdomains", () => {
  assert.equal(isSafeRawSearchUrl("https://pornhub.com/example"), false);
  assert.equal(isSafeRawSearchUrl("https://sub.xvideos.com/example"), false);
});

test("rejects URLs carrying common credential or personal-contact query parameters", () => {
  for (const key of ["token","access_token","api_key","auth","email","phone","password","session","signature"]) {
    assert.equal(isSafeRawSearchUrl("https://example.org/research?"+key+"=sensitive"), false, key);
  }
});
