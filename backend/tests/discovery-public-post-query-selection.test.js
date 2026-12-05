import test from "node:test";
import assert from "node:assert/strict";
import { buildDiscoveryQueries, selectPublicPostSearchQueries } from "../../supabase/functions/leadpilot-discovery-worker/query-builder.js";

test("SearXNG search rotates across public community post domains before generic web queries",()=>{
 const queries=buildDiscoveryQueries("construction","Pune",["construction","builder"]);
 const selectedSeeds=[0,1,2,3].map(seed=>selectPublicPostSearchQueries(queries,seed,2));
 for(const selected of selectedSeeds){
  assert.equal(selected.length,2);
  assert.ok(selected.every(query=>/site:(?:reddit\.com|quora\.com|facebook\.com\/groups|linkedin\.com\/posts)/i.test(query)));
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
