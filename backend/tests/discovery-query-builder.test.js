import test from "node:test";import assert from "node:assert/strict";import{buildBlueskyPostQueries,buildDiscoveryQueries,chooseBusinessCategory,cleanBusinessTerms,rotateDiscoveryQueries}from"../../supabase/functions/leadpilot-discovery-worker/query-builder.js";
test("construction niche prefers specific service",()=>assert.equal(chooseBusinessCategory("Service","Real Estate",["construction building","homes","real estate"]),"construction building"));
test("generic keywords are filtered",()=>assert.deepEqual(cleanBusinessTerms(["Service","Pune","construction building","homes","real estate"]),["construction building","homes","real estate"]));
test("business queries are expanded into intent-specific lanes and avoid editorial content",()=>{const q=buildDiscoveryQueries("Shoes","Pune",["shoes","running shoes","sneakers"]);assert.equal(q.length,25);assert.ok(q.some(x=>x.includes("looking for")&&x.includes("need")));assert.ok(q.some(x=>x.includes("under ₹500")&&x.includes("under ₹2000")));assert.ok(q.some(x=>x.includes("site:quora.com")));assert.ok(!q.some(x=>x.includes("site:reddit.com")));assert.ok(q.some(x=>x.includes("bulk")&&x.includes("wholesale")));assert.ok(q.every(x=>x.includes("Pune")&&x.includes("-news -article -press release")));});
test("construction query contains quote and construction-specific budget intent",()=>{const q=buildDiscoveryQueries("Construction services","Pune",["house construction","renovation"]);assert.ok(q.some(x=>x.includes("request a quote")||x.includes("quotation")));assert.ok(q.some(x=>x.includes("5 lakh")&&x.includes("per sq ft")));});
test("profile price ranges override category defaults",()=>{const q=buildDiscoveryQueries("Shoes","Pune",["shoes"],{priceRanges:["₹3000-₹6000"]});assert.ok(q.some(x=>x.includes("₹3000-₹6000")));const stringRange=buildDiscoveryQueries("Shoes","Pune",["shoes"],{priceRanges:"₹2500-₹4500"});assert.ok(stringRange.some(x=>x.includes("₹2500-₹4500")));});
test("generic fallback retains buying-intent phrases",()=>{const q=buildDiscoveryQueries("Service","Pune",["Service","Shop"]);assert.ok(q[0].includes("looking for")&&q[0].includes("-news -article"));});
test("query rotation changes query coverage across scans",()=>{const q=buildDiscoveryQueries("Shoes","Pune",["shoes"]);const first=rotateDiscoveryQueries(q,0,6),next=rotateDiscoveryQueries(q,6,6);assert.equal(first.length,6);assert.equal(next.length,6);assert.notDeepEqual(first,next);});
test("construction searches prioritize homeowner requirements and exclude procurement noise",()=>{
 const q=buildDiscoveryQueries("Construction services","Pune",["house construction","home builder"]);
 assert.ok(q.some(x=>x.includes("looking for a builder")&&x.includes("house construction")));
 assert.ok(q.some(x=>x.includes("ghar banwana hai")&&x.includes("contractor")));
 assert.ok(q.every(x=>x.includes("-subcontractor -supplier -vendor -labour -tender")));
});

test("public-post searches normalize Indian locality and city instead of exact state-country phrase",()=>{
 const q=buildDiscoveryQueries("Construction services","Kothrud, Pune, Maharashtra, India",["house construction","builder"]);
 const targeted=q.filter(x=>["site:quora.com","site:linkedin.com/posts","site:x.com","site:bsky.app/profile"].some(site=>x.includes(site)));
 assert.equal(targeted.length,4);
 assert.ok(targeted.every(x=>x.includes('"Kothrud" OR "Pune"')));
 assert.ok(targeted.every(x=>!x.includes('"Kothrud, Pune, Maharashtra, India"')));
});
test("buyer intent query does not require the first keyword twice",()=>{
 const q=buildDiscoveryQueries("Digital marketing","Pune",["digital marketing","SEO","social media marketing"]);
 const targeted=q.filter(x=>["site:quora.com","site:linkedin.com/posts","site:x.com","site:bsky.app/profile"].some(site=>x.includes(site)));
 assert.ok(targeted.every(x=>(x.match(/"digital marketing"/g)||[]).length===1));
 assert.ok(targeted.every(x=>x.includes('"seo"')&&x.includes('"social media marketing"')));
});


test("Bluesky buyer queries use first-person purchase context without duplicate category terms",()=>{
 const q=buildBlueskyPostQueries("Digital marketing","Pune",["digital marketing","SEO","social media marketing"]);
 assert.equal(q.length,4);
 assert.ok(q.some(x=>x.includes("looking for a digital marketing agency for my business")));
 assert.ok(q.some(x=>x.includes("need an SEO expert for my business")));
 assert.ok(q.some(x=>x.includes("recommend a social media marketing agency")));
 assert.ok(q.every(x=>(x.match(/digital marketing/gi)||[]).length<=1));
 assert.ok(q.every(x=>x.includes("Pune")));
});
test("Bluesky construction queries describe homeowner needs rather than seller keywords",()=>{
 const q=buildBlueskyPostQueries("Construction services","Pune",["construction","home builder"]);
 assert.ok(q.some(x=>x.includes("home builder for my house")));
 assert.ok(q.some(x=>x.includes("contractor for house construction")));
 assert.ok(q.every(x=>!x.includes("supplier")&&!x.includes("vendor")));
});
test("Bluesky generic queries retain a buyer request and quote context",()=>{
 const q=buildBlueskyPostQueries("Plumbing services","Nashik",["plumbing"]);
 assert.ok(q.some(x=>x.includes("need a plumber at home")));
 assert.ok(q.some(x=>x.includes("request a home repair quote")));
});

test("query rotation safely handles malformed seeds, limits and non-array input",()=>{
 const queries=["first","second","third","fourth"];
 for(const seed of [NaN,Infinity,-Infinity,null,true,"bad"])assert.deepEqual(rotateDiscoveryQueries(queries,seed,2),["first","second"]);
 assert.deepEqual(rotateDiscoveryQueries(queries,2,Infinity),["third","fourth","first","second"]);
 assert.deepEqual(rotateDiscoveryQueries(queries,2,NaN),["third","fourth","first","second"]);
 assert.deepEqual(rotateDiscoveryQueries(queries,2,-4),["third"]);
 assert.deepEqual(rotateDiscoveryQueries(null,0,6),[]);
 assert.deepEqual(rotateDiscoveryQueries("not-an-array",0,6),[]);
 assert.deepEqual(rotateDiscoveryQueries(queries,2.9,2),["third","fourth"]);
});

test("query rotation rejects boolean limits and accepts finite numeric strings",()=>{
 const queries=["one","two","three"];
 assert.deepEqual(rotateDiscoveryQueries(queries,0,true),queries);
 assert.deepEqual(rotateDiscoveryQueries(queries,0,false),queries);
 assert.deepEqual(rotateDiscoveryQueries(queries,0,"2"),["one","two"]);
 assert.deepEqual(rotateDiscoveryQueries(queries,"2",2),["three","one"]);
});
