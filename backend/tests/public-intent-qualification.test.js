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
test("preserves distinct matched terms", () => assert.deepEqual(matchBusinessTerms("water purifier and RO repair", ["water purifier", "RO repair"]), ["water purifier", "RO repair"]));
test("deduplicates identical post URLs", () => assert.equal(dedupePublicPosts([{url:"https://bsky.app/a"},{url:"https://bsky.app/a"}]).length, 1));
test("preserves unique post URLs", () => assert.equal(dedupePublicPosts([{url:"a"},{url:"b"}]).length, 2));
test("preserves first-seen order", () => assert.deepEqual(dedupePublicPosts([{url:"a",title:"first"},{url:"b"},{url:"a",title:"duplicate"}]).map(x=>x.title||x.url), ["first","b"]));
test("drops posts without URLs", () => assert.deepEqual(dedupePublicPosts([{title:"no url"},{url:"a"}]), [{url:"a"}]));
test("trims URL before deduplication", () => assert.equal(dedupePublicPosts([{url:" a "},{url:"a"}]).length, 1));
test("handles empty post list", () => assert.deepEqual(dedupePublicPosts([]), []));
test("handles non-array post input safely", () => assert.deepEqual(dedupePublicPosts(null), []));
test("does not mutate input posts", () => { const input=[{url:"a"}]; dedupePublicPosts(input); assert.equal(input.length,1); });
