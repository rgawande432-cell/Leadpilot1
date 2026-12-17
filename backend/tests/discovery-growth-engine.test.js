import test from "node:test";
import assert from "node:assert/strict";
import { buildDiscoveryQueries, chooseBusinessCategory, cleanBusinessTerms, rotateDiscoveryQueries } from "../../supabase/functions/leadpilot-discovery-worker/query-builder.js";

test("generic niche label falls back to meaningful business type before service labels", () => assert.equal(chooseBusinessCategory("Service","Real Estate",["construction building","homes","flats","real estate"]), "Real Estate"));
test("specific niche wins over generic business type and conflicting service labels", () => assert.equal(chooseBusinessCategory("Digital Marketing","Service",["construction building"]), "Digital Marketing"));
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
 assert.ok(queries.some(q=>q.includes("planning")&&q.includes("renovation")));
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
