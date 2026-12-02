import test from "node:test";
import assert from "node:assert/strict";
import { buildPublicPostQueries, expandBuyerTerms } from "../../supabase/functions/leadpilot-discovery-worker/query-builder.js";

test("digital marketing scans use direct local buyer-intent phrases and synonyms",()=>{
 const terms=expandBuyerTerms("Digital Marketing",["digital marketing","lead generation"],["social media marketing"]);
 const queries=buildPublicPostQueries("Digital Marketing","Pune",terms,["social media marketing"]);
 assert.deepEqual(queries,["Pune need digital marketing","Pune looking for SEO help","Pune anyone recommend social media marketing"]);
 for(const expected of ["marketing agency","SEO","social media manager","Google Ads"])assert.ok(terms.includes(expected));
});

test("construction scans search for homeowner and contractor requests",()=>{
 const terms=expandBuyerTerms("Construction services",["construction"],["house construction"]);
 const queries=buildPublicPostQueries("Construction services","Pune",terms,["house construction"]);
 assert.deepEqual(queries,["Pune need a contractor","Pune looking for a builder","Pune ghar banwana hai"]);
 for(const expected of ["builder","contractor","civil contractor","घर बनवाना"])assert.ok(terms.includes(expected));
});
