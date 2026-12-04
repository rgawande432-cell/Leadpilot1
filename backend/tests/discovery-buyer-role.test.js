import test from "node:test";
import assert from "node:assert/strict";
import { classify } from "../../supabase/functions/leadpilot-discovery-worker/classifier.js";

test("a homeowner asking for a construction quote is a customer buying-intent signal",()=>{
 const result=classify("Looking for a contractor for my 2BHK house construction in Pune. Please share quotation and per sq ft cost.",["house construction","construction","contractor"],"Pune",new Date().toISOString());
 assert.equal(result.buyerRole,"customer_or_buyer");
 assert.equal(result.intent,"explicit");
 assert.ok(result.score>=70);
});

test("a subcontractor requirement is vendor procurement, not a homeowner lead",()=>{
 const result=classify("Urgent need subcontractors for villa structure work in Pune. Contact number available.",["construction","villa structure"],"Pune");
 assert.equal(result.buyerRole,"vendor_or_procurement");
 assert.equal(result.intent,"research");
 assert.equal(result.score,0);
});

test("a construction company promotion is not a buyer lead",()=>{
 const result=classify("Contact us for floor plan, RCC design and construction services in Pune. WhatsApp us today.",["construction","RCC design"],"Pune");
 assert.equal(result.buyerRole,"seller_or_promotion");
 assert.equal(result.intent,"research");
 assert.equal(result.score,0);
});

test("a generic article mentioning construction is not a customer request",()=>{
 const result=classify("Pune construction market report: top trends and price update for 2026.",["construction"],"Pune");
 assert.equal(result.intent,"research");
 assert.equal(result.score,0);
});

test("Hindi homeowner request is recognized as buying intent",()=>{
 const result=classify("मुझे Pune में अपना घर बनवाना है, कोई अच्छा contractor बताइए।",["construction","contractor"],"Pune",new Date().toISOString());
 assert.equal(result.buyerRole,"customer_or_buyer");
 assert.ok(result.intent==="explicit"||result.intent==="question");
});

test("a local business seeking a digital marketing agency is a buyer, not a competitor directory",()=>{
 const result=classify("Pune businesses: I need a digital marketing agency for local SEO and social media. Any recommendations?",["digital marketing","marketing agency","SEO","social media marketing"],"Pune",new Date().toISOString());
 assert.equal(result.buyerRole,"customer_or_buyer");
 assert.ok(result.intent==="explicit"||result.intent==="question");
 assert.ok(result.score>=70);
});

test("a digital marketing agency promotion remains excluded",()=>{
 const result=classify("Best digital marketing agency in Pune. We offer SEO, social media and Google Ads. Call now for a free consultation.",["digital marketing","marketing agency","SEO"],"Pune");
 assert.equal(result.buyerRole,"seller_or_promotion");
 assert.equal(result.intent,"research");
 assert.equal(result.score,0);
});
