import test from "node:test";import assert from "node:assert/strict";import{buildBlueskyPostQueries,buildDiscoveryQueries,chooseBusinessCategory,cleanBusinessTerms,rotateDiscoveryQueries,scorePublicPostQueryIntent}from"../../supabase/functions/leadpilot-discovery-worker/query-builder.js";
test("residential property developers are routed to home-buyer category",()=>assert.equal(chooseBusinessCategory("Service","Real Estate",["construction building","homes","real estate"]),"real estate"));
test("generic keywords are filtered",()=>assert.deepEqual(cleanBusinessTerms(["Service","Pune","construction building","homes","real estate"]),["construction building","homes","real estate"]));
test("business queries are expanded into intent-specific lanes and avoid editorial content",()=>{const q=buildDiscoveryQueries("Shoes","Pune",["shoes","running shoes","sneakers"]);assert.equal(q.length,23);assert.ok(q.some(x=>x.includes("looking for")&&x.includes("need")));assert.ok(q.some(x=>x.includes("under ₹500")&&x.includes("under ₹2000")));assert.ok(q.some(x=>x.includes("site:quora.com")));assert.ok(q.every(x=>!(/compare price|price comparison|contact for|enquiry/i.test(x))));assert.ok(!q.some(x=>x.includes("site:reddit.com")));assert.ok(!q.some(x=>/need a supplier|looking for a manufacturer|seeking a vendor|wholesale supplier|bulk quotation/i.test(x)));assert.ok(q.every(x=>x.includes("Pune")&&x.includes("-news -article -press release")));});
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


test("Bluesky B2C discovery excludes digital marketing service procurement",()=>{
 const q=buildBlueskyPostQueries("Digital marketing","Pune",["digital marketing","SEO","social media marketing"]);
 assert.deepEqual(q,[]);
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

test("B2C retail query lanes do not add supplier or wholesale procurement intent",()=>{ const q=buildDiscoveryQueries("Shoes","Pune",["shoes","running shoes"]); assert.ok(q.some(x=>x.includes("looking for")||x.includes("buy OR purchase"))); assert.ok(q.every(x=>!/(need a supplier|looking for a manufacturer|seeking a vendor|wholesale supplier|bulk quotation)/i.test(x))); });

test("public-post query ranking downranks B2B procurement terms",()=>{
 const consumer=scorePublicPostQueryIntent('"Pune" need shoes site:x.com');
 const procurement=scorePublicPostQueryIntent('"Pune" need a supplier for bulk quotation site:x.com');
 assert.ok(consumer>procurement);
});


test("production property developer profile is classified from description, not generic construction label",()=>{
 const category=chooseBusinessCategory("Construction services","Construction",["Construction","development of flats"],"Creative construction is a real estate development company");
 assert.equal(category,"real estate");
});

test("residential property discovery uses explicit household buyer intent, not price-only or seller discovery",()=>{
 const queries=buildDiscoveryQueries("real estate","Pune, Maharashtra, India",["flat","apartment","2BHK"],{audience:"home buyers"});
 assert.ok(queries.length>=10 && queries.length<=12);
 assert.ok(queries.some(q=>q.includes("looking to buy")&&q.includes("2BHK")));
 assert.ok(queries.some(q=>q.includes("for my family")));
 assert.ok(queries.some(q=>q.includes("flat kharedi karaycha aahe")));
 assert.ok(queries.some(q=>q.includes("घर खरीदना है")));
 assert.ok(queries.every(q=>q.includes("Pune")&&q.includes("-news -article -press release")));
 assert.ok(queries.every(q=>!/price of|price for|flat recommendations|recommend a|we offer|contact us/i.test(q)));
});

test("Bluesky property recall excludes generic price-only and broker-promotion phrases",()=>{
 const q=buildBlueskyPostQueries("real estate","Pune, Maharashtra, India",["flat","apartment","2BHK"],["flats"]);
 assert.ok(q.length>0);
 assert.ok(q.some(x=>x.includes("looking to buy a flat")));
 assert.ok(q.some(x=>x.includes("ghar ghaycha aahe")));
 assert.ok(q.every(x=>!/price of|price chahiye|under 1000|flat price|recommend a local shop|recommend a property|suggest a project/i.test(x)));
 assert.ok(q.every(x=>!/-jobs/.test(x) || x.includes("Pune")));
});
