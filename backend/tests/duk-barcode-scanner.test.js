import test from "node:test";
import assert from "node:assert/strict";
import {scanBarcode,matchBarcodeCatalogueRows} from "../../ai-dukaan/invoice-capture.js";

test("barcode scanner returns one distinct code and always requires owner review",async()=>{
 const result=await scanBarcode({video:{readyState:2},detectorFactory:()=>({detect:async()=>[{rawValue:" 8901234567890 "},{rawValue:"8901234567890"}]})});
 assert.deepEqual(result.values,["8901234567890"]);
 assert.equal(result.ambiguous,false);
 assert.equal(result.requiresOwnerReview,true);
 assert.equal(result.safeToPost,false);
});

test("multiple distinct visible codes are ambiguous and cannot be acted on automatically",async()=>{
 const result=await scanBarcode({video:{},detectorFactory:()=>({detect:async()=>[{rawValue:"8901"},{rawValue:"8902"}]})});
 assert.deepEqual(result.values,["8901","8902"]);
 assert.equal(result.ambiguous,true);
 assert.equal(result.safeToPost,false);
});

test("scanner rejects absent video, missing detector, aborted work and malformed detector",async()=>{
 await assert.rejects(()=>scanBarcode({}),/video_element_required/);
 await assert.rejects(()=>scanBarcode({video:{},detectorFactory:null}),/barcode_detector_unavailable/);
 const controller=new AbortController();controller.abort();
 await assert.rejects(()=>scanBarcode({video:{},signal:controller.signal,detectorFactory:()=>({detect:async()=>[]})}),/scan_aborted/);
 await assert.rejects(()=>scanBarcode({video:{},detectorFactory:()=>({})}),/barcode_detector_unavailable/);
});

test("catalogue resolver accepts exactly one shop-scoped row and one active catalogue product",()=>{
 const product={id:"p1",name:"Rice",base_unit:"kg"};
 const matched=matchBarcodeCatalogueRows([{product_id:"p1",barcode:"8901"}],[product],"8901");
 assert.equal(matched.status,"matched");
 assert.equal(matched.product,product);
 assert.equal(matched.requiresOwnerReview,true);
 assert.equal(matched.safeToPost,false);
});

test("catalogue resolver fails closed for missing, duplicate, stale and invalid mappings",()=>{
 const product={id:"p1",name:"Rice"};
 assert.equal(matchBarcodeCatalogueRows([], [product],"8901").status,"not_found");
 assert.equal(matchBarcodeCatalogueRows([{product_id:"p1"},{product_id:"p1"}],[product],"8901").status,"ambiguous");
 assert.equal(matchBarcodeCatalogueRows([{product_id:"deleted"}],[product],"8901").status,"unmapped");
 assert.equal(matchBarcodeCatalogueRows([{product_id:"p1"}],[product],"").status,"invalid");
 assert.equal(matchBarcodeCatalogueRows([{product_id:"p1"}],[product],"x".repeat(129)).status,"invalid");
 assert.equal(matchBarcodeCatalogueRows([{product_id:"p1"}],[product],"bad\u0000code").status,"invalid");
});
