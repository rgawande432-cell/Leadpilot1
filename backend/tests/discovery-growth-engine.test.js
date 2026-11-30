import test from "node:test";
import assert from "node:assert/strict";
import { buildDiscoveryQueries, chooseBusinessCategory, cleanBusinessTerms, rotateDiscoveryQueries } from "../../supabase/functions/leadpilot-discovery-worker/query-builder.js";

test("generic niche label falls back to useful business type", () => assert.equal(chooseBusinessCategory("Service","Real Estate",["construction building","homes","flats"]),"Real Estate"));
test("generic terms filtered", () => assert.deepEqual(cleanBusinessTerms(["Service","Pune","construction building","homes","flats","real estate"]),["construction building","homes","flats","real estate"]));
test("query matrix expands buyer intent, local and urgency", () => {
 const category=chooseBusinessCategory("Service","Real Estate",["construction building","homes","flats"]);
 const queries=buildDiscoveryQueries(category,"Pune",["Service","Real Estate","construction building","homes","flats"]);
 assert.equal(queries.length,6); assert.ok(queries.every(q=>q.includes("Pune")));
 assert.ok(queries.some(q=>q.includes("looking for")&&q.includes("quote")));
 assert.ok(queries.some(q=>q.includes("availability")&&q.includes("booking")));
 assert.ok(queries.some(q=>q.includes("urgent")&&q.includes("today")));
 assert.ok(queries.some(q=>q.includes("vendor")&&q.includes("supplier")));
 assert.ok(queries.every(q=>!/\\bService\\b/i.test(q)));
});
test("all-generic terms safely fall back", () => {
 assert.equal(chooseBusinessCategory("Service","Retail",["Shop"]),"Service");
 assert.equal(buildDiscoveryQueries("Service","Pune",["Service","Shop"]).length,1);
});

test("query rotation changes subset between scans and is deterministic", () => {
 const all=buildDiscoveryQueries("Real Estate","Pune",["homes","flats","construction"]);
 const a=rotateDiscoveryQueries(all,0,3),b=rotateDiscoveryQueries(all,2,3);
 assert.equal(a.length,3);assert.equal(b.length,3);assert.notDeepEqual(a,b);assert.deepEqual(a,rotateDiscoveryQueries(all,0,3));
});
