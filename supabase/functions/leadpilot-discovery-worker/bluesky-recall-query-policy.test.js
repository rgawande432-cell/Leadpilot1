import test from "node:test";
import assert from "node:assert/strict";
import { buildBlueskyRecallQueries, selectBlueskyRecallQueries } from "./bluesky-recall-query-policy.js";

test("residential property recall targets household purchase demand", () => {
  const q=buildBlueskyRecallQueries("real estate",["property"],["flats","apartments","residential development"]);
  for (const phrase of ["looking to buy a flat","need a 2bhk flat","want to buy an apartment","request a property viewing"]) assert.ok(q.includes(phrase),phrase);
  assert.ok(!q.includes("looking for real estate"));
});
test("residential recall includes Hindi and Marathi purchase phrases", () => {
  const q=buildBlueskyRecallQueries("residential real estate",["flats"],["2BHK"]);
  for (const phrase of ["ghar kharidna hai","flat kharedi karaycha aahe","मुझे फ्लैट खरीदना है","मला फ्लॅट घ्यायचा आहे"]) assert.ok(q.includes(phrase),phrase);
});
test("residential query selection remains deterministic and bounded", () => {
  const q=buildBlueskyRecallQueries("real estate",["property"],["flats"]);
  const a=selectBlueskyRecallQueries(q,3,6),b=selectBlueskyRecallQueries(q,3,6);
  assert.equal(a.length,6); assert.equal(new Set(a).size,6); assert.deepEqual(a,b);
  assert.ok(a.every(x=>x.length<=90));
});
