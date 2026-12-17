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

test("a business seeking a marketing agency is B2B service procurement, not a B2C lead",()=>{
 const result=classify("Pune businesses: I need a digital marketing agency for local SEO and social media. Any recommendations?",["digital marketing","marketing agency","SEO","social media marketing"],"Pune",new Date().toISOString());
 assert.equal(result.buyerRole,"business_procurement");
 assert.equal(result.b2bServiceProcurement,true);
 assert.equal(result.hasDirectIntent,false);
 assert.equal(result.intent,"research");
 assert.equal(result.score,0);
});

test("a digital marketing agency promotion remains excluded",()=>{
 const result=classify("Best digital marketing agency in Pune. We offer SEO, social media and Google Ads. Call now for a free consultation.",["digital marketing","marketing agency","SEO"],"Pune");
 assert.equal(result.buyerRole,"seller_or_promotion");
 assert.equal(result.intent,"research");
 assert.equal(result.score,0);
});

test("an agency directory is classified as competitor research, not a buyer",()=>{
 const result=classify("Top 10 digital marketing agencies and SEO companies in Pune: directory and comparison.",["digital marketing","marketing agency","SEO"],"Pune",new Date().toISOString());
 assert.equal(result.buyerRole,"competitor_or_directory");
 assert.equal(result.intent,"research");
 assert.equal(result.score,0);
});

test("a shop seeking an agency recommendation is excluded as B2B service procurement",()=>{
 const result=classify("I need a digital marketing agency in Pune. Can anyone recommend a provider for my shop?",["digital marketing","marketing agency"],"Pune",new Date().toISOString());
 assert.equal(result.buyerRole,"business_procurement");
 assert.equal(result.b2bServiceProcurement,true);
 assert.equal(result.intent,"research");
 assert.equal(result.score,0);
});

test("a business advertising its own agency services is excluded as a seller",()=>{
 const result=classify("We are a digital marketing agency in Pune. We provide SEO and social media services. Contact us for a free consultation.",["digital marketing","SEO","social media"],"Pune",new Date().toISOString());
 assert.equal(result.buyerRole,"seller_or_promotion");
 assert.equal(result.intent,"research");
 assert.equal(result.score,0);
});

test("area matching accepts any configured target location",()=>{
 const pune=classify("Looking for shoes in Pune under 2000",["shoes"],"Pune;Mumbai","2026-12-05",false);
 const mumbai=classify("Need shoes in Mumbai under 2000",["shoes"],"Pune;Mumbai","2026-12-05",false);
 assert.equal(pune.areaMatch,true);
 assert.equal(mumbai.areaMatch,true);
});

test("multi-location matching does not accept unrelated cities from shared state or country names",()=>{
 const delhi=classify("Looking for shoes in Delhi under 2000",["shoes"],"Pune, Maharashtra, India; Mumbai, Maharashtra, India","2026-12-05",false);
 assert.equal(delhi.areaMatch,false);
});


test("a business seeking a supplier is B2B procurement and never a B2C buyer lead",()=>{
 const result=classify("We need a reliable supplier for 500 office chairs in Pune. Please share a quotation.",["office chairs","supplier"],"Pune",new Date().toISOString());
 assert.equal(result.buyerRole,"business_procurement");
 assert.equal(result.b2bProcurement,true);
 assert.equal(result.hasDirectIntent,false);
 assert.equal(result.intent,"research");
 assert.equal(result.score,0);
});

test("a manufacturer advertising its own products remains excluded as a seller",()=>{
 const result=classify("We are a manufacturer and supplier of office chairs in Pune. Contact us for wholesale orders.",["office chairs","supplier"],"Pune",new Date().toISOString());
 assert.equal(result.buyerRole,"seller_or_promotion");
 assert.equal(result.intent,"research");
 assert.equal(result.score,0);
});

test("Delhi remains a valid target location even though it is also a Union Territory",()=>{
 const result=classify("Looking for shoes in Delhi under 2000",["shoes"],"Delhi, India","2026-12-05",false);
 assert.equal(result.areaMatch,true);
 assert.equal(result.areaInEvidence,true);
});
test("multi-word target locations require the full location phrase, not one shared word",()=>{
 const partial=classify("Looking for shoes in York under 2000",["shoes"],"New York, NY, USA","2026-12-05",false);
 const full=classify("Looking for shoes in New York under 2000",["shoes"],"New York, NY, USA","2026-12-05",false);
 assert.equal(partial.areaMatch,false);
 assert.equal(full.areaMatch,true);
});
test("a state-level target remains matchable when selected as the primary target area",()=>{
 const result=classify("Looking for office chairs across Maharashtra",["office chairs"],"Maharashtra, India","2026-12-05",false);
 assert.equal(result.areaMatch,true);
});

test("consumer home-service requests remain eligible and are not mistaken for B2B procurement",()=>{
 const result=classify("Looking for a plumber to fix my home bathroom in Pune. Please share price.",["plumber","bathroom repair"],"Pune",new Date().toISOString());
 assert.equal(result.b2bServiceProcurement,false);
 assert.equal(result.buyerRole,"customer_or_buyer");
 assert.ok(result.intent==="explicit"||result.intent==="question");
});
