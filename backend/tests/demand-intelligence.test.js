import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const source=readFileSync(new URL("../../leadpilot/phase32-35/demand-intelligence.js",import.meta.url),"utf8");
const sandbox={window:{},URL};
runInNewContext(source,sandbox);
const build=sandbox.window.UrbanLeadsDemandIntelligence.buildReport;
const buildWithUrls=(rows,business,now)=>build(rows.map((row,i)=>({...row,url:row.url||`https://x.com/source-${i}/status/${1234567890+i}`})),business,now);
const now=new Date("2026-12-07T12:00:00Z");
const business={business_type:"Furniture",niche:"sofa",services:["sofa repair"],location:"Pune"};
test("only dated, fresh, category/location-matched explicit buyer requests are counted",()=>{
 const rows=[
  {title:"Looking for a sofa in Pune",snippet:"Need a sofa urgently",domain:"a.example",published_at:"2026-12-06T10:00:00Z",url:"https://x.com/a/status/12345678901"},
  {title:"Need a sofa in Pune",snippet:"Recommend a sofa seller",domain:"b.example",published_at:"2026-12-05T10:00:00Z",url:"https://x.com/b/status/12345678902"},
  {title:"We offer sofa sales in Pune",domain:"c.example",published_at:"2026-12-06T10:00:00Z"},
  {title:"Looking for a laptop in Pune",domain:"d.example",published_at:"2026-12-06T10:00:00Z"},
  {title:"Looking for a sofa in Pune",domain:"e.example"},
  {title:"Looking for a sofa in Pune",domain:"f.example",published_at:"2026-10-01T10:00:00Z"}
 ];
 const r=buildWithUrls(rows,business,now);
 assert.equal(r.metrics.scanned,6);
 assert.equal(r.metrics.datedRelevant,2);
 assert.equal(r.metrics.undated,1);
 assert.equal(r.metrics.stale,1);
 assert.equal(r.metrics.notBuyerIntent,1);
 assert.equal(r.metrics.notCategoryOrLocationRelevant,1);
 assert.equal(r.status,"Research candidates found");
});
test("does not claim a trend from a small or single-source sample",()=>{
 const r=buildWithUrls([{title:"Need a sofa in Pune",domain:"a.example",published_at:"2026-12-06T10:00:00Z"}],business,now);
 assert.equal(r.status,"Research candidates found");
 assert.equal(r.metrics.uniqueDomains,1);
});
test("empty and undated research never becomes demand",()=>{
 const r=buildWithUrls([{title:"Need a sofa in Pune",domain:"a.example"}],business,now);
 assert.equal(r.metrics.datedRelevant,0);
 assert.equal(r.status,"No current evidence");
});
const page=readFileSync(new URL("../../index.html",import.meta.url),"utf8");
test("dashboard has an evidence-separated Demand Intelligence panel",()=>{
 assert.ok(page.includes('id="demandIntelligencePanel"'));
 assert.ok(page.includes('data-demand-refresh'));
 assert.ok(page.includes("UrbanLeadsDemandIntelligence"));
});

test("search query metadata cannot manufacture buyer intent, category or location evidence",()=>{
 const rows=[
  {title:"Everyone has a price",snippet:"Everyone has a price, bas aukat honi chahiye",query:'"Pune" looking for a sofa',domain:"a.example",published_at:"2026-12-06T10:00:00Z"},
  {title:"Looking for a service",snippet:"Need help soon",query:'"Pune" need a sofa',domain:"b.example",published_at:"2026-12-06T10:00:00Z"},
  {title:"Looking for a sofa",snippet:"Need a sofa quote",query:'"Pune" looking for a sofa',domain:"c.example",published_at:"2026-12-06T10:00:00Z"}
 ];
 const r=buildWithUrls(rows,business,now);
 assert.equal(r.metrics.datedRelevant,0);
 assert.equal(r.metrics.notBuyerIntent,1);
 assert.equal(r.metrics.notCategoryOrLocationRelevant,2);
});

test("Hindi and Marathi buyer wording and locality tokens are matched without query metadata",()=>{
 const localBusiness={business_type:"Furniture",niche:"सोफा",services:["सोफा दुरुस्ती"],location:"पुणे, महाराष्ट्र"};
 const r=buildWithUrls([{title:"मला सोफा पाहिजे पुणे",snippet:"घरासाठी सोफा हवा आहे",query:"untrusted search query only",domain:"local.example",published_at:"2026-12-06T10:00:00Z"}],localBusiness,now);
 assert.equal(r.metrics.datedRelevant,1);
 assert.equal(r.metrics.notCategoryOrLocationRelevant,0);
});

test("account interface copy is English-only and uses the registered UrbanLeads mark",()=>{
 assert.ok(page.includes('aria-label="registered trademark">®</sup>'));
 assert.ok(page.includes("Enter a valid email address."));
 assert.ok(page.includes("Password must be at least 6 characters."));
 assert.ok(!/enter karein|kam se kam|nahi hua|pehle se hai|attempts ho gaye|login nahi ho paya|account ban gaya/i.test(page));
});

test("demand trend requires enough independent evidence in both 30-day periods",()=>{
 const rows=[
  {title:"Looking for a sofa in Pune",snippet:"Need a sofa for my living room",domain:"a.example",published_at:"2026-12-06T10:00:00Z"},
  {title:"Need a sofa in Pune",snippet:"Looking for a sofa",domain:"b.example",published_at:"2026-12-05T10:00:00Z"},
  {title:"Looking for a sofa in Pune",snippet:"Need a sofa",domain:"c.example",published_at:"2026-12-04T10:00:00Z"},
  {title:"Need a sofa in Pune",snippet:"Looking for a sofa",domain:"d.example",published_at:"2026-11-06T10:00:00Z"},
  {title:"Looking for a sofa in Pune",snippet:"Need a sofa",domain:"e.example",published_at:"2026-11-05T10:00:00Z"},
  {title:"Need a sofa in Pune",snippet:"Looking for a sofa",domain:"f.example",published_at:"2026-11-04T10:00:00Z"}
 ];
 const r=buildWithUrls(rows,business,now);
 assert.equal(r.metrics.datedRelevant,3);
 assert.equal(r.metrics.previousPeriodRelevant,3);
 assert.equal(r.trend.status,"measurable_sample");
 assert.equal(r.trend.direction,"stable");
 assert.equal(r.location.matchedPosts,3);
 assert.ok(r.recommendations.length>=2);
});

test("trend remains unavailable when only one period has evidence",()=>{
 const rows=[
  {title:"Looking for a sofa in Pune",snippet:"Need a sofa",domain:"a.example",published_at:"2026-12-06T10:00:00Z"},
  {title:"Need a sofa in Pune",snippet:"Looking for a sofa",domain:"b.example",published_at:"2026-12-05T10:00:00Z"},
  {title:"Looking for a sofa in Pune",snippet:"Need a sofa",domain:"c.example",published_at:"2026-12-04T10:00:00Z"}
 ];
 const r=buildWithUrls(rows,business,now);
 assert.equal(r.trend.status,"insufficient_data");
 assert.equal(r.trend.label,"Insufficient sample");
});

test("Demand Intelligence exposes duplicate and invalid source-link exclusions in the dashboard",()=>{
 assert.ok(page.includes("Duplicate / invalid links"));
 assert.ok(page.includes("m.duplicateSources+m.invalidSourceUrls"));
});

test("duplicate source URLs and tracking variants cannot inflate demand or trend counts",()=>{
 const rows=[
  {title:"Looking for a sofa in Pune",snippet:"Need a sofa",domain:"a.example",published_at:"2026-12-06T10:00:00Z",url:"https://x.com/a/status/12345678903?utm_source=feed"},
  {title:"Looking for a sofa in Pune",snippet:"Need a sofa",domain:"a.example",published_at:"2026-12-06T10:00:00Z",url:"https://x.com/a/status/12345678903#discussion"}
 ];
 const r=build(rows,business,now);
 assert.equal(r.metrics.scanned,2);
 assert.equal(r.metrics.datedRelevant,1);
 assert.equal(r.metrics.duplicateSources,1);
 assert.equal(r.trend.status,"insufficient_data");
});
test("missing or non-http source URLs are excluded from evidence counts",()=>{
 const rows=[
  {title:"Looking for a sofa in Pune",snippet:"Need a sofa",domain:"a.example",published_at:"2026-12-06T10:00:00Z"},
  {title:"Need a sofa in Pune",snippet:"Looking for a sofa",domain:"b.example",published_at:"2026-12-06T05:00:00Z",url:"javascript:alert(1)"}
 ];
 const r=build(rows,business,now);
 assert.equal(r.metrics.datedRelevant,0);
 assert.equal(r.metrics.invalidSourceUrls,2);
 assert.equal(r.status,"No current evidence");
});


test("state and country names cannot substitute for the configured target city",()=>{
 const r=buildWithUrls([{title:"Looking for a sofa in Mumbai Maharashtra",snippet:"Need a sofa for my home",domain:"mumbai.example",published_at:"2026-12-06T10:00:00Z"}],business,now);
 assert.equal(r.metrics.datedRelevant,0);
 assert.equal(r.metrics.notCategoryOrLocationRelevant,1);
});
test("state-only business location remains usable when no city or locality is configured",()=>{
 const stateBusiness={...business,location:"Maharashtra, India"};
 const r=buildWithUrls([{title:"Looking for a sofa in Pune Maharashtra",snippet:"Need a sofa",domain:"pune.example",published_at:"2026-12-06T10:00:00Z"}],stateBusiness,now);
 assert.equal(r.metrics.datedRelevant,1);
});
test("Demand Intelligence excludes property listings and profile pages even when text resembles buyer intent",()=>{
 const r=buildWithUrls([
  {title:"Looking for a flat in Pune",snippet:"Need an apartment urgently",domain:"99acres.com",published_at:"2026-12-06T10:00:00Z",url:"https://99acres.com/property/example"},
  {title:"Looking for a sofa in Pune",snippet:"Need a sofa",domain:"linkedin.com",published_at:"2026-12-06T10:00:00Z",url:"https://linkedin.com/in/example"}
 ],business,now);
 assert.equal(r.metrics.datedRelevant,0);
 assert.equal(r.metrics.invalidSourceUrls,2);
});
test("Demand Intelligence accepts approved HTTPS public customer-post URLs only",()=>{
 const r=buildWithUrls([
  {title:"Looking for a sofa in Pune",snippet:"Need a sofa for my home",domain:"x.com",published_at:"2026-12-06T10:00:00Z",url:"https://x.com/customer/status/1234567890"},
  {title:"Need a sofa in Pune",snippet:"Recommend a sofa seller",domain:"bsky.app",published_at:"2026-12-06T10:00:00Z",url:"https://bsky.app/profile/customer.bsky.social/post/abc123"}
 ],business,now);
 assert.equal(r.metrics.datedRelevant,2);
});


test("Quora profile, topic and directory pages are not treated as buyer-authored posts",()=>{
 const r=buildWithUrls([
  {title:"Looking for a sofa in Pune",snippet:"Need a sofa",domain:"quora.com",published_at:"2026-12-06T10:00:00Z",url:"https://www.quora.com/profile/Example-User"},
  {title:"Looking for a sofa in Pune",snippet:"Need a sofa",domain:"quora.com",published_at:"2026-12-06T10:00:00Z",url:"https://www.quora.com/topic/Furniture"},
  {title:"Looking for a sofa in Pune",snippet:"Need a sofa",domain:"quora.com",published_at:"2026-12-06T10:00:00Z",url:"https://www.quora.com/What-is-a-good-sofa-for-a-small-flat"}
 ],business,now);
 assert.equal(r.metrics.datedRelevant,1);
 assert.equal(r.metrics.invalidSourceUrls,2);
});

test("state and country names cannot substitute for a configured target city",()=>{
 const r=buildWithUrls([{title:"Looking for a sofa in Mumbai Maharashtra",snippet:"Need a sofa for my home",domain:"mumbai.example",published_at:"2026-12-06T10:00:00Z"}],business,now);
 assert.equal(r.metrics.datedRelevant,0);
 assert.equal(r.metrics.notCategoryOrLocationRelevant,1);
});

test("state-only business location remains usable when no city or locality is configured",()=>{
 const stateBusiness={...business,location:"Maharashtra, India"};
 const r=buildWithUrls([{title:"Looking for a sofa in Pune Maharashtra",snippet:"Need a sofa",domain:"pune.example",published_at:"2026-12-06T10:00:00Z"}],stateBusiness,now);
 assert.equal(r.metrics.datedRelevant,1);
});
