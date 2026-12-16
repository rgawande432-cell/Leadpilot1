import test from "node:test";
import assert from "node:assert/strict";
import { selectProviderBalancedCandidates } from "../../supabase/functions/leadpilot-discovery-worker/provider-balanced-candidate-policy.js";

const item = (provider, id) => ({ provider, id });

test("returns empty for non-array input", () => assert.deepEqual(selectProviderBalancedCandidates(null), []));
test("returns empty for empty input", () => assert.deepEqual(selectProviderBalancedCandidates([]), []));
test("preserves all candidates when below the limit", () => {
 const rows=[item("x",1),item("bsky",2),item("x",3)];
 assert.deepEqual(selectProviderBalancedCandidates(rows),rows);
});
test("balances two providers round-robin", () => {
 const rows=[item("x",1),item("x",2),item("x",3),item("bsky",4),item("bsky",5)];
 assert.deepEqual(selectProviderBalancedCandidates(rows,4).map(x=>x.id),[1,4,2,5]);
});
test("prevents a dominant first provider from occupying the whole cap", () => {
 const rows=[...Array.from({length:100},(_,i)=>item("linkedin",i)),...Array.from({length:8},(_,i)=>item("x",100+i))];
 const selected=selectProviderBalancedCandidates(rows,60);
 assert.equal(selected.length,60);
 assert.ok(selected.some(x=>x.provider==="x"));
 assert.equal(selected.filter(x=>x.provider==="x").length,8);
});
test("keeps original order within each provider", () => {
 const rows=[item("a",1),item("a",2),item("b",3),item("b",4),item("a",5)];
 assert.deepEqual(selectProviderBalancedCandidates(rows,5).filter(x=>x.provider==="a").map(x=>x.id),[1,2,5]);
});
test("retains first-seen provider ordering", () => {
 const rows=[item("b",1),item("a",2),item("c",3),item("b",4),item("a",5),item("c",6)];
 assert.deepEqual(selectProviderBalancedCandidates(rows,3).map(x=>x.id),[1,2,3]);
});
test("handles one provider without reordering", () => {
 const rows=Array.from({length:20},(_,i)=>item("only",i));
 assert.deepEqual(selectProviderBalancedCandidates(rows,10),rows.slice(0,10));
});
test("handles many providers fairly", () => {
 const rows=["a","a","a","a","b","b","c","d"].map((p,i)=>item(p,i));
 const selected=selectProviderBalancedCandidates(rows,8);
 assert.deepEqual(selected.map(x=>x.id),[0,4,6,7,1,5,2,3]);
});
test("does not mutate input array", () => {
 const rows=[item("a",1),item("a",2),item("b",3)], before=rows.slice();
 selectProviderBalancedCandidates(rows,2);
 assert.deepEqual(rows,before);
});
test("does not mutate candidate objects", () => {
 const rows=[item("a",1),item("b",2)], before=rows.map(x=>({...x}));
 selectProviderBalancedCandidates(rows,2);
 assert.deepEqual(rows,before);
});
test("skips null and malformed candidate entries", () => {
 const rows=[null,item("a",1),[],item("b",2),false];
 assert.deepEqual(selectProviderBalancedCandidates(rows,5).map(x=>x.id),[1,2]);
});
test("normalizes missing provider into a stable bucket", () => {
 const rows=[{id:1},{id:2},item("x",3)];
 assert.deepEqual(selectProviderBalancedCandidates(rows,3).map(x=>x.id),[1,3,2]);
});
test("clamps negative limits to zero", () => assert.deepEqual(selectProviderBalancedCandidates([item("a",1)],-1),[]));
test("floors fractional limits", () => assert.equal(selectProviderBalancedCandidates([item("a",1),item("a",2)],1.9).length,1));
test("clamps large limits to two hundred", () => {
 const rows=Array.from({length:250},(_,i)=>item("a",i));
 assert.equal(selectProviderBalancedCandidates(rows,999).length,200);
});
test("defaults invalid limit to sixty", () => {
 const rows=Array.from({length:80},(_,i)=>item("a",i));
 assert.equal(selectProviderBalancedCandidates(rows,"bad").length,60);
});
test("handles zero limit", () => assert.deepEqual(selectProviderBalancedCandidates([item("a",1)],0),[]));
test("handles a provider with one item among large provider buckets", () => {
 const rows=[...Array.from({length:90},(_,i)=>item("heavy",i)),item("rare",90)];
 const selected=selectProviderBalancedCandidates(rows,30);
 assert.ok(selected.some(x=>x.provider==="rare"));
});
test("does not invent or duplicate candidates", () => {
 const rows=[item("a",1),item("a",2),item("b",3)];
 const selected=selectProviderBalancedCandidates(rows,3);
 assert.equal(new Set(selected).size,selected.length);
 assert.ok(selected.every(x=>rows.includes(x)));
});
test("is deterministic for repeated identical input", () => {
 const rows=[item("a",1),item("b",2),item("a",3)];
 assert.deepEqual(selectProviderBalancedCandidates(rows,3),selectProviderBalancedCandidates(rows,3));
});
test("preserves source evidence fields without rewriting", () => {
 const rows=[{provider:"x",url:"https://x.com/status/1",date:"2026-12-16",score:91},{provider:"bsky",url:"https://bsky.app/profile/a/post/b",date:"2026-12-16",score:85}];
 assert.deepEqual(selectProviderBalancedCandidates(rows,2),rows);
});
test("100-case provider order matrix never excludes a non-empty provider when cap allows", () => {
 for(let n=1;n<=10;n++) for(let m=1;m<=10;m++) {
  const rows=[...Array.from({length:n},(_,i)=>item("first",i)),...Array.from({length:m},(_,i)=>item("second",100+i))];
  const cap=Math.min(20,n+m);
  const selected=selectProviderBalancedCandidates(rows,cap);
  assert.ok(selected.some(x=>x.provider==="first"));
  if(cap>=2) assert.ok(selected.some(x=>x.provider==="second"));
 }
});
test("100-case dominant-provider matrix retains minority candidates when cap permits", () => {
 for(let dominant=5;dominant<=24;dominant++) for(let minority=1;minority<=5;minority++) {
  const rows=[...Array.from({length:dominant},(_,i)=>item("dominant",i)),...Array.from({length:minority},(_,i)=>item("minority",100+i))];
  const selected=selectProviderBalancedCandidates(rows,Math.min(30,dominant+minority));
  assert.equal(selected.filter(x=>x.provider==="minority").length,minority);
 }
});
test("empty provider names do not create empty buckets", () => {
 const rows=[{provider:" ",id:1},{provider:null,id:2},item("x",3)];
 assert.deepEqual(selectProviderBalancedCandidates(rows,3).map(x=>x.id),[1,3,2]);
});
test("provider names are capped to a bounded key", () => {
 const long="p".repeat(100);
 const rows=[{provider:long,id:1},{provider:long,id:2},item("x",3)];
 assert.equal(selectProviderBalancedCandidates(rows,3).length,3);
});
test("limit is independent of provider count", () => {
 const rows=Array.from({length:80},(_,i)=>item("p"+i,i));
 assert.equal(selectProviderBalancedCandidates(rows,60).length,60);
});
test("candidate sequence is balanced across three sources", () => {
 const rows=["a","a","a","b","b","b","c","c","c"].map((p,i)=>item(p,i));
 assert.deepEqual(selectProviderBalancedCandidates(rows,6).map(x=>x.provider),["a","b","c","a","b","c"]);
});
test("does not relax approved candidate eligibility", () => {
 const approved=[item("x",1),item("bsky",2)];
 const selected=selectProviderBalancedCandidates(approved,10);
 assert.ok(selected.every(x=>approved.includes(x)));
});
