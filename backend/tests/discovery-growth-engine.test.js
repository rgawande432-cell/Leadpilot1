import test from "node:test";
import assert from "node:assert/strict";
import { buildDiscoveryQueries, chooseBusinessCategory, cleanBusinessTerms, rotateDiscoveryQueries } from "../../supabase/functions/leadpilot-discovery-worker/query-builder.js";

test("residential property developer profile overrides generic service niche and construction terms", () => assert.equal(chooseBusinessCategory("Service","Real Estate",["construction building","homes","flats","real estate"]), "real estate"));
test("generic terms filtered", () => assert.deepEqual(cleanBusinessTerms(["Service","Pune","construction building","homes","flats","real estate"]), ["construction building","homes","flats","real estate"]));
test("Growth Engine creates up to 25 buyer-intent lanes with local context", () => {
 const category=chooseBusinessCategory("Service","Real Estate",["construction building","homes","flats"]);
 const queries=buildDiscoveryQueries(category,"Pune",["Service","Real Estate","construction building","homes","flats"]);
 assert.equal(queries.length,25); assert.ok(queries.every(q=>q.includes("Pune")));
 assert.ok(queries.some(q=>q.includes("looking for")&&q.includes("request a quote")));
 assert.ok(queries.some(q=>q.includes("buy OR purchase")));
 assert.ok(queries.some(q=>q.includes("anyone recommend")));
 assert.ok(queries.some(q=>q.includes("chahiye")));
 assert.ok(queries.some(q=>q.includes("मुझे चाहिए")));
 assert.ok(queries.some(q=>q.includes("availability")&&q.includes("booking")));
 assert.ok(queries.some(q=>q.includes("urgent")&&q.includes("today")));
 assert.ok(queries.some(q=>q.includes("5 lakh")&&q.includes("per sq ft")));
 assert.ok(queries.some(q=>q.includes("construction budget")||q.includes("estimate")));
 assert.ok(queries.some(q=>q.includes("-vendor")&&q.includes("-supplier")));
 assert.ok(queries.some(q=>q.includes("ready to move")||q.includes("resale flat")));
});
test("all-generic terms safely fall back", () => {
 assert.equal(chooseBusinessCategory("Service","Retail",["Shop"]), "Service");
 assert.equal(buildDiscoveryQueries("Service","Pune",["Service","Shop"]).length,1);
});
test("rotating batches are deterministic, distinct, and cover all query lanes", () => {
 const all=buildDiscoveryQueries("Real Estate","Pune",["homes","flats","construction"]);
 const batches=[0,3,6,9,12,15,18,21,24].map(seed=>rotateDiscoveryQueries(all,seed,3));
 assert.equal(all.length,25);
 for(const batch of batches)assert.equal(batch.length,3);
 assert.deepEqual(batches[0],rotateDiscoveryQueries(all,0,3));
 assert.equal(new Set(batches.flat()).size,25);
});


test("property developer with generic construction category is routed from business description",()=>{
 const category=chooseBusinessCategory("Construction services","Construction",["Construction","development of flats"],"Creative construction is a real estate development company");
 assert.equal(category,"real estate");
 const queries=buildDiscoveryQueries(category,"Pune",["Construction","development of flats","homes","flats"],{services:["Construction","development of flats"]});
 assert.ok(queries.some(q=>q.includes("flat")&&q.includes("Pune")));
});


test("misspelled real-estate profile is still classified from explicit flat-development service",()=>{
 const category=chooseBusinessCategory("Construction services","Construction",["Construction","development of flats"],"Creative construction is a reaal estate development company");
 assert.equal(category,"real estate");
});
test("ordinary residential construction contractors remain in construction service category",()=>{
 const category=chooseBusinessCategory("Construction services","Construction",["home construction","renovation"],"Residential home construction and renovation contractor");
 assert.equal(category,"Construction services");
});
