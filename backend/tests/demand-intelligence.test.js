import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const source=readFileSync(new URL("../../leadpilot/phase32-35/demand-intelligence.js",import.meta.url),"utf8");
const sandbox={window:{}};
runInNewContext(source,sandbox);
const build=sandbox.window.UrbanLeadsDemandIntelligence.buildReport;
const now=new Date("2026-12-07T12:00:00Z");
const business={business_type:"Furniture",niche:"sofa",services:["sofa repair"],location:"Pune"};
test("only dated, fresh, category/location-matched explicit buyer requests are counted",()=>{
 const rows=[
  {title:"Looking for a sofa in Pune",snippet:"Need a sofa urgently",domain:"a.example",published_at:"2026-12-06T10:00:00Z",url:"https://a.example/1"},
  {title:"Need a sofa in Pune",snippet:"Recommend a sofa seller",domain:"b.example",published_at:"2026-12-05T10:00:00Z",url:"https://b.example/2"},
  {title:"We offer sofa sales in Pune",domain:"c.example",published_at:"2026-12-06T10:00:00Z"},
  {title:"Looking for a laptop in Pune",domain:"d.example",published_at:"2026-12-06T10:00:00Z"},
  {title:"Looking for a sofa in Pune",domain:"e.example"},
  {title:"Looking for a sofa in Pune",domain:"f.example",published_at:"2026-10-01T10:00:00Z"}
 ];
 const r=build(rows,business,now);
 assert.equal(r.metrics.scanned,6);
 assert.equal(r.metrics.datedRelevant,2);
 assert.equal(r.metrics.undated,1);
 assert.equal(r.metrics.stale,1);
 assert.equal(r.metrics.notBuyerIntent,1);
 assert.equal(r.metrics.notCategoryOrLocationRelevant,1);
 assert.equal(r.status,"Research candidates found");
});
test("does not claim a trend from a small or single-source sample",()=>{
 const r=build([{title:"Need a sofa in Pune",domain:"a.example",published_at:"2026-12-06T10:00:00Z"}],business,now);
 assert.equal(r.status,"Research candidates found");
 assert.equal(r.metrics.uniqueDomains,1);
});
test("empty and undated research never becomes demand",()=>{
 const r=build([{title:"Need a sofa in Pune",domain:"a.example"}],business,now);
 assert.equal(r.metrics.datedRelevant,0);
 assert.equal(r.status,"No current evidence");
});
const page=readFileSync(new URL("../../index.html",import.meta.url),"utf8");
test("dashboard has an evidence-separated Demand Intelligence panel",()=>{
 assert.ok(page.includes('id="demandIntelligencePanel"'));
 assert.ok(page.includes('data-demand-refresh'));
 assert.ok(page.includes("UrbanLeadsDemandIntelligence"));
});
