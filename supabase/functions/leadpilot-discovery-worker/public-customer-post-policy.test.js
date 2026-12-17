import { isPublicCustomerPostUrl } from "./public-customer-post-policy.js";

Deno.test("Quora question slug is accepted as a public question page",()=>{
 if(!isPublicCustomerPostUrl("https://www.quora.com/Where-can-I-find-a-reliable-home-contractor-in-Pune")) throw new Error("Valid Quora question slug was rejected");
});
Deno.test("Quora answer URL is accepted",()=>{
 if(!isPublicCustomerPostUrl("https://www.quora.com/Where-can-I-find-a-reliable-home-contractor-in-Pune/answer/Example-User")) throw new Error("Valid Quora answer URL was rejected");
});
Deno.test("Quora profile URL is rejected",()=>{
 if(isPublicCustomerPostUrl("https://www.quora.com/profile/Example-User")) throw new Error("Quora profile URL was accepted as a buyer post");
});
Deno.test("Quora topic URL is rejected",()=>{
 if(isPublicCustomerPostUrl("https://www.quora.com/topic/Construction")) throw new Error("Quora topic URL was accepted as a buyer post");
});
Deno.test("short Quora slug is rejected",()=>{
 if(isPublicCustomerPostUrl("https://www.quora.com/Construction")) throw new Error("Non-question Quora slug was accepted");
});
Deno.test("X status URL is accepted",()=>{
 if(!isPublicCustomerPostUrl("https://x.com/example/status/1234567890123456789")) throw new Error("X status URL was rejected");
});
Deno.test("X profile URL is rejected",()=>{
 if(isPublicCustomerPostUrl("https://x.com/example")) throw new Error("X profile URL was accepted");
});
Deno.test("Bluesky post URL is accepted",()=>{
 if(!isPublicCustomerPostUrl("https://bsky.app/profile/example.com/post/abc123")) throw new Error("Bluesky post URL was rejected");
});
Deno.test("Bluesky profile URL is rejected",()=>{
 if(isPublicCustomerPostUrl("https://bsky.app/profile/example.com")) throw new Error("Bluesky profile URL was accepted");
});
Deno.test("LinkedIn post URL is accepted",()=>{
 if(!isPublicCustomerPostUrl("https://www.linkedin.com/posts/example_buyer-request-activity-123456789")) throw new Error("LinkedIn post URL was rejected");
});
Deno.test("LinkedIn company page is rejected",()=>{
 if(isPublicCustomerPostUrl("https://www.linkedin.com/company/example")) throw new Error("LinkedIn company page was accepted");
});
Deno.test("HTTP post URLs are rejected",()=>{
 if(isPublicCustomerPostUrl("http://x.com/example/status/1234567890123456789")) throw new Error("Insecure post URL was accepted");
});
Deno.test("Facebook remains excluded pending terms review",()=>{
 if(isPublicCustomerPostUrl("https://www.facebook.com/groups/example/posts/123")) throw new Error("Facebook URL was accepted");
});
Deno.test("Instagram remains excluded pending terms review",()=>{
 if(isPublicCustomerPostUrl("https://www.instagram.com/p/example/")) throw new Error("Instagram URL was accepted");
});

Deno.test("strict platform post path boundary regression matrix", () => {
 const cases = [
  ["https://x.com/person/status/123", true],
  ["https://x.com/person/status/123/photo/1", true],
  ["https://x.com/person/status/123abc", false],
  ["https://x.com/person/status-old/123", false],
  ["https://x.com/person/prestatus/123", false],
  ["https://x.com/status/123", false],
  ["https://twitter.com/person/status/999", true],
  ["https://twitter.com.evil.test/person/status/999", false],
  ["https://bsky.app/profile/user/post/abc", true],
  ["https://bsky.app/profile/user/poster/abc", false],
  ["https://bsky.app/profiles/user/post/abc", false],
  ["https://bsky.app/profile/user/post/", false],
  ["https://bsky.app/profile/user/post/abc/extra", false],
  ["https://linkedin.com/posts/person_update-activity-123", true],
  ["https://linkedin.com/posts-extra/person_update", false],
  ["https://linkedin.com/company/person", false],
  ["https://linkedin.com/feed/update/urn:li:activity:12345", true],
  ["https://linkedin.com/feed/update/urn:li:activity:abc", false],
  ["https://quora.com/Where-can-I-find-a-builder-in-Pune", true],
  ["https://quora.com/profile/Where-can-I-find-a-builder-in-Pune", false],
  ["https://quora.com/topic/Where-can-I-find-a-builder-in-Pune", false],
  ["https://quora.com/Where-can-I-find-a-builder-in-Pune/answer/author", true],
  ["https://quora.com/Where-can-I-find-a-builder-in-Pune/answer", false],
  ["http://x.com/person/status/123", false],
 ];
 for (const [url, expected] of cases) {
  if (isPublicCustomerPostUrl(url) !== expected) throw new Error("Unexpected public-post classification: " + url);
 }
});
