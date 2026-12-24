import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {normalizeInvoiceText,parseInvoiceDraft,scanBarcode,recognizeInvoiceImage} from "../../ai-dukaan/invoice-capture.js";

test("invoice OCR text becomes a review-only draft with conservative exact product matching",()=>{
 const result=parseInvoiceDraft("Invoice No: INV-2026/14\n2026-12-24\nRice 10 kg @ 55\nMystery item 2 pcs 20\nGST 18",{products:[{id:"p1",name:"Rice"}]});
 assert.equal(result.ok,true);assert.equal(result.invoiceNumber,"INV-2026/14");assert.equal(result.date,"2026-12-24");
 assert.equal(result.items.length,2);assert.equal(result.items[0].productId,"p1");assert.equal(result.items[0].productMatch,"exact_name");
 assert.equal(result.items[1].productId,null);assert.equal(result.items[1].productMatch,"unmatched");
 assert.equal(result.requiresOwnerReview,true);assert.equal(result.safeToPost,false);
});

test("ambiguous products never auto-map and empty OCR text fails closed",()=>{
 const result=parseInvoiceDraft("Rice 4 kg 50",{products:[{id:"a",name:"Rice"},{id:"b",name:"Rice"}]});
 assert.equal(result.items[0].productId,null);assert.equal(result.items[0].productMatch,"ambiguous");
 assert.equal(parseInvoiceDraft("   ").error,"empty_text");
});

test("barcode scanning deduplicates values and flags multiple distinct codes",async()=>{
 const result=await scanBarcode({video:{},detectorFactory:()=>({detect:async()=>[{rawValue:"8901"},{rawValue:"8901"},{rawValue:"8902"}]})});
 assert.deepEqual(result.values,["8901","8902"]);assert.equal(result.ambiguous,true);assert.equal(result.safeToPost,false);
});

test("barcode scanner rejects absent video and unsupported detector",async()=>{
 await assert.rejects(()=>scanBarcode({}),/video_element_required/);
 await assert.rejects(()=>scanBarcode({video:{},detectorFactory:null}),/barcode_detector_unavailable/);
});

test("OCR requires an image and an explicitly supplied recognition adapter",async()=>{
 await assert.rejects(()=>recognizeInvoiceImage({type:"text/plain"}),/image_file_required/);
 const file={type:"image/jpeg"};
 assert.equal((await recognizeInvoiceImage(file)).error,"ocr_provider_not_configured");
 const result=await recognizeInvoiceImage(file,{recognizeText:async()=>"Soap 2 pcs 15"});
 assert.equal(result.items[0].description,"Soap");assert.equal(result.safeToPost,false);
});

test("invoice normalization strips control characters and preserves readable lines",()=>{
 const result=normalizeInvoiceText("  Bill\u0000 No: B-2  \n Rice  3 kg ");
 assert.equal(result.ok,true);assert.match(result.text,/Bill No: B-2/);assert.equal(result.lines.length,2);
});


test("native barcode detector absence fails closed for typed-entry fallback",async()=>{
 await assert.rejects(()=>scanBarcode({video:{}}),/barcode_detector_unavailable/);
});

test("aborted barcode scan does not call detector",async()=>{
 let called=false;
 await assert.rejects(()=>scanBarcode({video:{},signal:{aborted:true},detectorFactory:()=>({detect:async()=>{called=true;return[];}})}),/scan_aborted/);
 assert.equal(called,false);
});

test("OCR provider failures are returned as errors and never mark a draft safe",async()=>{
 await assert.rejects(()=>recognizeInvoiceImage({type:"image/png"},{recognizeText:async()=>{throw new Error("decode failed");}}),/decode failed/);
 const parsed=parseInvoiceDraft("Rice 1 kg 10");
 assert.equal(parsed.safeToPost,false);assert.equal(parsed.requiresOwnerReview,true);
});

test("invoice capture UI is owner-review-only and includes camera and manual barcode paths",()=>{
 const html=readFileSync(new URL("../../ai-dukaan-manager.html",import.meta.url),"utf8");
 assert.match(html,/id="invoiceImage"/);assert.match(html,/id="runOcr"/);
 assert.match(html,/id="invoiceOwnerConfirm"/);assert.match(html,/id="startBarcode"/);
 assert.match(html,/id="manualBarcode"/);assert.match(html,/id="lookupBarcode"/);
 assert.match(html,/createWorker/);assert.match(html,/"eng"/);assert.match(html,/duk_product_barcodes/);
 assert.match(html,/No inventory transaction has been created/);
});
