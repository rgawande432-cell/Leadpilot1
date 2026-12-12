import test from "node:test";
import assert from "node:assert/strict";
import { isPublicCustomerPostUrl, canonicalizePublicPostUrl, publicPostDedupeKey } from "../../supabase/functions/leadpilot-discovery-worker/public-customer-post-policy.js";

test("accepts public user-authored community and social post URLs",()=>{
 for(const url of [
  "https://bsky.app/profile/customer.bsky.social/post/3lxyz123",
  "https://www.linkedin.com/posts/member_need-a-contractor_123/",
  "https://x.com/customer/status/123456789",
  "https://www.quora.com/Where-can-I-find-a-builder-in-Pune/answer/Person",
 ])assert.equal(isPublicCustomerPostUrl(url),true,url);
});

test("rejects news, articles, directories, shopping pages, promotions, and deferred sources",()=>{
 for(const url of [
  "https://news.google.com/rss/articles/abc",
  "https://example.com/blog/how-to-build-a-house",
  "https://www.google.com/search?q=builder+pune",
  "https://www.facebook.com/groups/punecommunity/posts/123456/",
  "https://www.quora.com/topic/Construction-in-Pune",
  "https://www.quora.com/Where-can-I-find-a-builder-in-Pune",
  "https://www.linkedin.com/company/builder-company/posts/",
  "https://x.com/customer/status/123456789/analytics",
  "https://bsky.app/profile/customer.bsky.social/post/3lxyz123/likes",
  "https://www.instagram.com/p/AbCdEf123/",
  "https://www.facebook.com/ABCConstruction/",
  "https://bsky.app/profile/customer.bsky.social",
  "https://www.linkedin.com/company/builder-company/",
  "https://www.amazon.in/sports-shoes/dp/123",
  "https://www.reddit.com/r/pune/comments/12zfwuj/real_estate_rant/",
  "https://old.reddit.com/r/pune/comments/abc123/need_a_builder/",
  "https://www.reddit.com/r/pune/",
  "https://www.reddit.com/r/pune/"
 ])assert.equal(isPublicCustomerPostUrl(url),false,url);
});

test("rejects unsafe or malformed URLs",()=>{
 for(const url of ["javascript:alert(1)","not a url","file:///etc/passwd"])assert.equal(isPublicCustomerPostUrl(url),false,url);
});


test("canonicalization removes tracking parameters but preserves the public post identity",()=>{
 const a=canonicalizePublicPostUrl("https://www.x.com/customer/status/123456789?utm_source=feed&ref_src=twsrc%5Etfw&lang=en#reply");
 const b=canonicalizePublicPostUrl("https://x.com/customer/status/123456789?lang=en");
 assert.equal(a,b);
 assert.equal(publicPostDedupeKey(a),publicPostDedupeKey(b));
});

test("canonicalization rejects non-post pages and never creates dedupe keys for them",()=>{
 for(const url of ["https://www.quora.com/topic/Construction-in-Pune","https://www.linkedin.com/company/builder-company/posts/","https://x.com/customer/status/123456789/analytics"]){
  assert.equal(canonicalizePublicPostUrl(url),null,url);
  assert.equal(publicPostDedupeKey(url),null,url);
 }
});
