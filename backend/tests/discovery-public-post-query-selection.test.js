import test from "node:test";
import assert from "node:assert/strict";
import { buildDiscoveryQueries, buildPublicPostQueries, buildTargetedPublicPostQueries, selectPublicPostSearchQueries, selectBalancedPublicPostSearchQueries } from "../../supabase/functions/leadpilot-discovery-worker/query-builder.js";

test("SearXNG search rotates across public community post domains before generic web queries",()=>{
 const queries=buildDiscoveryQueries("construction","Pune",["construction","builder"]);
 const selectedSeeds=[0,1,2,3].map(seed=>selectPublicPostSearchQueries(queries,seed,2));
 for(const selected of selectedSeeds){
  assert.equal(selected.length,2);
  assert.ok(selected.every(query=>/site:(?:quora\.com|linkedin\.com\/posts|x\.com|bsky\.app\/profile)/i.test(query)));
 }
 const joined=selectedSeeds.flat().join("\n");
 assert.ok(!joined.includes("site:reddit.com"),"Reddit remains excluded until terms review is approved");
 for(const domain of ["quora.com","linkedin.com/posts","x.com","bsky.app/profile"]){
  assert.ok(joined.includes("site:"+domain),`expected rotated coverage for ${domain}`);
 }
});

test("search query selection falls back safely when no site-restricted lanes exist",()=>{
 assert.deepEqual(selectPublicPostSearchQueries(["general buyer query","another query"],0,2),["general buyer query","another query"]);
 assert.deepEqual(selectPublicPostSearchQueries([],0,2),[]);
});

test("construction public-post lanes take priority over broad real-estate profile terms",()=>{
 const queries=buildPublicPostQueries("Construction services","Pune, Maharashtra, India",["house construction","renovation","real estate","flats"]);
 assert.ok(queries.length>0);
 assert.ok(queries.every(query=>/\bPune\b/i.test(query)),"every query must retain the target city");
 assert.ok(queries.some(query=>/looking for a builder|need a contractor|house construction/i.test(query)));
 assert.ok(!queries.some(query=>/looking to buy a flat|need a 2BHK|resale flat/i.test(query)));
});
test("construction targeted-post queries retain exact target area and personal buyer intent",()=>{
 const queries=buildTargetedPublicPostQueries("Construction services","Pune, Maharashtra, India",["house construction","renovation","real estate"]);
 assert.ok(queries.length>0);
 assert.ok(queries.every(query=>query.includes('"Pune"')));
 assert.ok(queries.some(query=>/need a contractor|house construction quote|ghar banwana/i.test(query)));
 assert.ok(!queries.some(query=>/flat|apartment|property buyer/i.test(query)));
});


test("residential SearXNG query selection prefers explicit purchase intent over generic price chatter", () => {
  const queries = buildTargetedPublicPostQueries(
    "real estate",
    "Pune",
    ["residential construction","property development","flat construction","2BHK","3BHK","builder","contractor"],
    ["Construction","development of flats"]
  );
  const selected = selectBalancedPublicPostSearchQueries(queries, 0, 4);
  assert.equal(selected.length, 4);
  assert.ok(selected.every(query => /looking to buy a flat|looking for a 2BHK flat|want to buy an apartment|need a flat in my area|घर खरीदना है|मुझे 2BHK चाहिए|flat kharedi karaycha aahe|mujhe flat kharidna hai|mala flat ghaycha aahe|मुझे flat खरीदना है|मला flat विकत घ्यायचे आहे/i.test(query)));
  assert.ok(selected.every(query => !/mujhe flat ka price chahiye/i.test(query)));
  assert.equal(new Set(selected.map(query => query.match(/site:([^ ]+)/)?.[1])).size, 4);
});

test("regional localized buyer query phrases avoid generic price-only intent", () => {
  const queries = buildTargetedPublicPostQueries("real estate", "Pune", ["flat","apartment","property development"], ["development of flats"]);
  assert.ok(queries.some(query => query.includes("mujhe flat kharidna hai")));
  assert.ok(queries.some(query => query.includes("mala flat ghaycha aahe")));
  assert.ok(!queries.some(query => query.includes("mujhe flat ka price chahiye")));
});
