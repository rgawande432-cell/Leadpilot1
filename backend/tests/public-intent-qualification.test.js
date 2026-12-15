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
