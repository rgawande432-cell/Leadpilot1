import test from "node:test";
import assert from "node:assert/strict";
import { evaluatePublicIntentCandidate as evaluate } from "../../supabase/functions/public-intent-search/qualification-policy.js";

const now = Date.parse("2026-12-16T12:00:00.000Z");
const valid = (overrides = {}) => evaluate({
  post: { date: "2026-12-15T12:00:00.000Z" },
  text: "Looking for a water purifier service in Pune",
  matched: ["water purifier"],
  areaMatch: true,
  now,
  ...overrides
});

test("accepts a dated fresh direct buyer request", () => assert.equal(valid().eligible, true));
test("rejects missing publication date", () => { const r=valid({post:{}}); assert.equal(r.eligible,false); assert.equal(r.freshness_reason,"missing_publication_date"); });
test("rejects empty publication date", () => assert.equal(valid({post:{date:""}}).fresh,false));
test("rejects whitespace publication date", () => assert.equal(valid({post:{date:"   "}}).fresh,false));
test("rejects invalid publication date", () => { const r=valid({post:{date:"yesterday maybe"}}); assert.equal(r.eligible,false); assert.equal(r.freshness_reason,"invalid_publication_date"); });
test("rejects future publication date", () => { const r=valid({post:{date:"2026-12-17T12:00:00.000Z"}}); assert.equal(r.eligible,false); assert.equal(r.freshness_reason,"future_publication_date"); });
test("rejects one millisecond future date", () => assert.equal(valid({post:{date:"2026-12-16T12:00:00.001Z"}}).fresh,false));
test("accepts exact current timestamp", () => assert.equal(valid({post:{date:"2026-12-16T12:00:00.000Z"}}).fresh,true));
test("rejects posts older than 21 days", () => { const r=valid({post:{date:"2026-11-24T11:59:59.999Z"}}); assert.equal(r.eligible,false); assert.equal(r.freshness_reason,"stale_publication_date"); });
test("accepts posts exactly at 21-day boundary", () => assert.equal(valid({post:{date:"2026-11-25T12:00:00.000Z"}}).fresh,true));
test("rejects missing business term match", () => assert.equal(valid({matched:[]}).eligible,false));
test("rejects missing source location evidence", () => assert.equal(valid({areaMatch:false}).eligible,false));
test("recognizes a buyer looking for a supplier", () => { const r=valid({text:"Need a supplier for industrial water filters in Pune",matched:["water filters"]}); assert.equal(r.buyer_supply,true); assert.equal(r.seller_or_procurement,false); assert.equal(r.eligible,true); });
test("recognizes a buyer looking for a manufacturer", () => assert.equal(valid({text:"Looking for a manufacturer of water filters in Pune"}).eligible,true));
test("recognizes a buyer asking for a quotation", () => assert.equal(valid({text:"Requesting quotations for water purifier installation in Pune"}).eligible,true));
test("rejects supplier self-promotion", () => { const r=valid({text:"We are a supplier of water purifiers in Pune"}); assert.equal(r.eligible,false); assert.equal(r.seller_or_procurement,true); });
test("rejects manufacturer self-promotion", () => assert.equal(valid({text:"We manufacture water purifiers and offer our services in Pune"}).eligible,false));
test("rejects generic promotional call to action", () => assert.equal(valid({text:"Water purifier available now, contact us for best price in Pune"}).eligible,false));
test("rejects labour recruitment", () => assert.equal(valid({text:"Need labourers for water purifier installation project in Pune"}).eligible,false));
test("buyer supplier intent overrides supplier-word false positive", () => assert.equal(valid({text:"Seeking reliable local vendors for water purifier supply in Pune"}).eligible,true));
test("does not infer a buyer from no direct intent", () => assert.equal(valid({text:"Water purifier service in Pune",matched:["water purifier"]}).eligible,false));
test("reports freshness reason before weaker relevance reasons", () => assert.equal(valid({post:{},matched:[],areaMatch:false}).review_reason,"missing publication date."));
test("returns stable structured output", () => { const a=valid(),b=valid(); assert.deepEqual(a,b); });
test("does not mutate post evidence", () => { const post={date:"2026-12-15"}; valid({post}); assert.equal(post.date,"2026-12-15"); });

import { matchBusinessTerms, dedupePublicPosts } from "../../supabase/functions/public-intent-search/qualification-policy.js";

test("matches exact multiword service phrase", () => assert.deepEqual(matchBusinessTerms("Need water purifier in Pune", ["water purifier"]), ["water purifier"]));
test("matches all words when punctuation separates phrase", () => assert.deepEqual(matchBusinessTerms("Need purifier for clean water", ["water purifier"]), ["water purifier"]));
test("does not match one word from a multiword service", () => assert.deepEqual(matchBusinessTerms("Need clean water in Pune", ["water purifier"]), []));
test("does not match unrelated substring", () => assert.deepEqual(matchBusinessTerms("Need waterproofing", ["water"]), []));
test("matches a single whole word", () => assert.deepEqual(matchBusinessTerms("Need tiles urgently", ["tiles"]), ["tiles"]));
test("ignores case differences", () => assert.deepEqual(matchBusinessTerms("WATER PURIFIER needed", ["water purifier"]), ["water purifier"]));
test("normalizes repeated whitespace", () => assert.deepEqual(matchBusinessTerms("water   purifier needed", ["water purifier"]), ["water purifier"]));
test("matches every meaningful token in three-word service", () => assert.deepEqual(matchBusinessTerms("Need residential solar panel installation", ["solar panel installation"]), ["solar panel installation"]));
test("rejects partial three-word service match", () => assert.deepEqual(matchBusinessTerms("Need solar installation", ["solar panel installation"]), []));
test("ignores duplicate terms", () => assert.deepEqual(matchBusinessTerms("water purifier", ["water purifier", "water purifier"]), ["water purifier"]));
test("handles empty terms", () => assert.deepEqual(matchBusinessTerms("water purifier", []), []));
test("handles non-array terms safely", () => assert.deepEqual(matchBusinessTerms("water purifier", null), []));
test("handles empty text safely", () => assert.deepEqual(matchBusinessTerms("", ["water purifier"]), []));
test("handles non-string term values safely", () => assert.deepEqual(matchBusinessTerms("water purifier", [null, "water purifier"]), ["water purifier"]));
test("preserves distinct matched terms in normalized form", () => assert.deepEqual(matchBusinessTerms("water purifier and RO repair", ["water purifier", "RO repair"]), ["water purifier", "ro repair"]));
test("deduplicates identical post URLs", () => assert.equal(dedupePublicPosts([{url:"https://bsky.app/a"},{url:"https://bsky.app/a"}]).length, 1));
test("preserves unique post URLs", () => assert.equal(dedupePublicPosts([{url:"a"},{url:"b"}]).length, 2));
test("preserves first-seen order", () => assert.deepEqual(dedupePublicPosts([{url:"a",title:"first"},{url:"b"},{url:"a",title:"duplicate"}]).map(x=>x.title||x.url), ["first","b"]));
test("drops posts without URLs", () => assert.deepEqual(dedupePublicPosts([{title:"no url"},{url:"a"}]), [{url:"a"}]));
test("trims URL before deduplication", () => assert.equal(dedupePublicPosts([{url:" a "},{url:"a"}]).length, 1));
test("handles empty post list", () => assert.deepEqual(dedupePublicPosts([]), []));
test("handles non-array post input safely", () => assert.deepEqual(dedupePublicPosts(null), []));
test("does not mutate input posts", () => { const input=[{url:"a"}]; dedupePublicPosts(input); assert.equal(input.length,1); });

import { canonicalizePublicPostUrl, normalizeBusinessSearchText } from "../../supabase/functions/public-intent-search/qualification-policy.js";

test("rejects car substring inside carpet", () => assert.deepEqual(matchBusinessTerms("Need carpet cleaning", ["car"]), []));
test("matches car as a complete word", () => assert.deepEqual(matchBusinessTerms("Need a car mechanic", ["car"]), ["car"]));
test("matches short acronym AC as a complete token", () => assert.deepEqual(matchBusinessTerms("Need AC repair in Pune", ["AC repair"]), ["ac repair"]));
test("does not match AC inside a larger token", () => assert.deepEqual(matchBusinessTerms("Need a space heater repair", ["AC"]), []));
test("matches short acronym RO as a complete token", () => assert.deepEqual(matchBusinessTerms("Need RO water purifier", ["RO"]), ["ro"]));
test("does not match RO inside a larger token", () => assert.deepEqual(matchBusinessTerms("Need professional purifier service", ["RO"]), []));
test("matches multiword terms regardless of word order", () => assert.deepEqual(matchBusinessTerms("Need purifier water urgently", ["water purifier"]), ["water purifier"]));
test("requires every token in a multiword term", () => assert.deepEqual(matchBusinessTerms("Need water filter", ["water purifier"]), []));
test("matches punctuation-separated product terms", () => assert.deepEqual(matchBusinessTerms("Need CCTV-installation in Pune", ["CCTV installation"]), ["cctv installation"]));
test("matches Unicode Hindi terms without stripping letters", () => assert.deepEqual(matchBusinessTerms("मुझे पानी purifier चाहिए", ["पानी purifier"]), ["पानी purifier"]));
test("normalizes composed and decomposed Unicode consistently", () => assert.equal(normalizeBusinessSearchText("café"), normalizeBusinessSearchText("cafe\u0301")));
test("ignores duplicate terms after case and whitespace normalization", () => assert.deepEqual(matchBusinessTerms("water purifier", ["Water Purifier", " water   purifier "]), ["water purifier"]));
test("does not match empty or punctuation-only terms", () => assert.deepEqual(matchBusinessTerms("water purifier", ["", "!!!"]), []));
test("does not coerce objects into search terms", () => assert.deepEqual(matchBusinessTerms("water purifier", [{toString:()=>"water"}]), []));
test("handles non-string search text safely", () => assert.deepEqual(matchBusinessTerms(null, ["water"]), []));
test("canonicalizes hostname case and www prefix", () => assert.equal(canonicalizePublicPostUrl("https://WWW.BSKY.APP/profile/a/post/b"), "https://bsky.app/profile/a/post/b"));
test("removes tracking query parameters", () => assert.equal(canonicalizePublicPostUrl("https://example.com/post/1?utm_source=test&fbclid=abc"), "https://example.com/post/1"));
test("removes fragments from public post URLs", () => assert.equal(canonicalizePublicPostUrl("https://example.com/post/1#comments"), "https://example.com/post/1"));
test("normalizes trailing path slash", () => assert.equal(canonicalizePublicPostUrl("https://example.com/post/1///"), "https://example.com/post/1"));
test("sorts retained query parameters deterministically", () => assert.equal(canonicalizePublicPostUrl("https://example.com/post?a=2&b=1"), "https://example.com/post?a=2&b=1"));
test("preserves meaningful query parameters", () => assert.equal(canonicalizePublicPostUrl("https://example.com/post?id=42"), "https://example.com/post?id=42"));
test("rejects unsupported URL protocols", () => assert.equal(canonicalizePublicPostUrl("javascript:alert(1)"), ""));
test("rejects URLs containing credentials", () => assert.equal(canonicalizePublicPostUrl("https://user:pass@example.com/post"), ""));
test("deduplicates www, tracking and fragment URL variants", () => assert.equal(dedupePublicPosts([{url:"https://www.example.com/post/1?utm_source=a"},{url:"https://example.com/post/1#reply"}]).length, 1));
test("preserves distinct posts with meaningful query IDs", () => assert.equal(dedupePublicPosts([{url:"https://example.com/post?id=1"},{url:"https://example.com/post?id=2"}]).length, 2));
test("drops posts with empty URLs", () => assert.deepEqual(dedupePublicPosts([{url:""},{url:null}]), []));
test("canonical URL dedupe keeps first evidence record unchanged", () => { const first={url:"https://www.example.com/post?utm_campaign=x",title:"first"}; const second={url:"https://example.com/post",title:"second"}; const rows=dedupePublicPosts([first,second]); assert.equal(rows[0],first); assert.equal(rows[0].title,"first"); });
test("canonical URL dedupe does not mutate URL input", () => { const row={url:"https://www.example.com/post?utm_source=x#top"}; dedupePublicPosts([row]); assert.equal(row.url,"https://www.example.com/post?utm_source=x#top"); });
