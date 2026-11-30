import test from "node:test";
import assert from "node:assert/strict";
import { buildOpportunityRadar, buildResearchTrendRadar, buildMarketingExperiment, weeklyOpportunityFingerprint } from "../../supabase/functions/leadpilot-discovery-worker/growth-intelligence.js";

test("Opportunity Radar clusters qualified buyer signals into themes",()=>{
 const signals=[
  {title:"Looking for price quote for flooring",description:"Need cost and quotation",url:"https://a.test/1",domain:"a.test",intent:"explicit",matchedTerms:["flooring"],areaMatch:true,fresh:true},
  {title:"Need quote for flooring in Pune",description:"request price",url:"https://b.test/2",domain:"b.test",intent:"explicit",matchedTerms:["flooring"],areaMatch:true,fresh:true},
  {title:"Anyone recommend flooring providers",description:"recommendation",url:"https://c.test/3",domain:"c.test",intent:"question",matchedTerms:["flooring"],areaMatch:true,fresh:true}
 ];
 const radar=buildOpportunityRadar(signals,"flooring","Pune");
 assert.ok(radar.length>0);
 assert.equal(radar[0].signal_count,2);
 assert.ok(radar[0].quality_score>=0&&radar[0].quality_score<=100);
 assert.ok(radar[0].evidence_urls.length<=8);
});
test("marketing experiments create 3 distinct non-guaranteed enquiry variants",()=>{
 const draft=buildMarketingExperiment("flooring","Pune",{theme:"pricing-and-quotes"});
 assert.equal(draft.variants.length,3);
 assert.ok(draft.variants.every(v=>v.cta&&v.hook&&v.body));
 assert.ok(draft.hypothesis.includes("compare variants"));
});

test("weekly opportunity fingerprint is stable within a UTC week and changes across themes",()=>{
 const a=weeklyOpportunityFingerprint("biz-1","pricing-and-quotes","2026-11-30T12:00:00Z");
 const b=weeklyOpportunityFingerprint("biz-1","pricing-and-quotes","2026-12-02T12:00:00Z");
 const c=weeklyOpportunityFingerprint("biz-1","recommendations","2026-11-30T12:00:00Z");
 assert.equal(a,b);
 assert.notEqual(a,c);
});

test("GDELT research radar produces grounded topic suggestions without treating news as leads",()=>{
 const articles=[
  {title:"Local construction projects expand",description:"Infrastructure development reported this week",url:"https://news.test/project-1"},
  {title:"New project opens in city",description:"Expansion and project news",url:"https://news.test/project-2"}
 ];
 const radar=buildResearchTrendRadar(articles,"construction","Pune");
 assert.ok(radar.length>0);
 assert.equal(radar[0].theme,"projects-and-infrastructure");
 assert.ok(radar[0].quality_score<=55);
 assert.ok(radar[0].summary.includes("not verified demand"));
 assert.ok(radar[0].evidence_urls.every(url=>url.startsWith("https://news.test/")));
});
