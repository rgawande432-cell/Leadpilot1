import test from "node:test";
import assert from "node:assert/strict";
import { deduplicateRawResearchResults } from "./raw-research-dedupe-policy.js";

test("deduplicates canonical URLs including fragments and www aliases",()=>{
 const rows=deduplicateRawResearchResults([
  {url:"https://www.example.org/path#first",title:"short",description:"brief"},
  {url:"https://example.org/path#second",title:"long",description:"longer source context"},
  {url:"https://example.org/other",title:"other",description:"other"}
 ]);
 assert.equal(rows.length,2);
 assert.equal(rows[0].url,"https://example.org/path");
 assert.equal(rows[0].description,"longer source context");
 assert.equal(rows[0].domain,"example.org");
});

test("excludes unsafe and social-network URLs before dedupe",()=>{
 const rows=deduplicateRawResearchResults([
  {url:"http://example.org/a"},
  {url:"https://user:pass@example.org/b"},
  {url:"https://example.org/c?token=secret"},
  {url:"https://facebook.com/groups/a"},
  {url:"https://instagram.com/p/a"},
  {url:"https://example.org/safe"}
 ]);
 assert.deepEqual(rows.map(x=>x.url),["https://example.org/safe"]);
});

test("keeps the strongest description and valid publication date across duplicates",()=>{
 const rows=deduplicateRawResearchResults([
  {url:"https://example.org/a",description:"short"},
  {url:"https://example.org/a#duplicate",description:"a much longer description",date:"2026-12-20"}
 ]);
 assert.equal(rows.length,1);
 assert.equal(rows[0].description,"a much longer description");
 assert.equal(rows[0].date,"2026-12-20");
});

test("bounds result count and handles malformed inputs",()=>{
 const rows=deduplicateRawResearchResults([null,{url:"bad"},...Array.from({length:130},(_,i)=>({url:"https://example.org/"+i}))],20);
 assert.equal(rows.length,20);
});
