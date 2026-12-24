import test from "node:test";
import assert from "node:assert/strict";
import { parseDukaanVoiceCommand, makeDukaanStockDraft } from "../../ai-dukaan/voice-command.js";

const products=[
 {id:"p-rice",name:"Rice",sku:"RICE-1",base_unit:"kg"},
 {id:"p-soap",name:"Soap",sku:"SOAP-2",base_unit:"piece"},
 {id:"p-cement",name:"Cement",sku:"CEM-3",base_unit:"bag"}
];

test("English voice commands parse purchase and sale without posting",()=>{
 const purchase=parseDukaanVoiceCommand("purchase 10 kg rice",products);
 assert.equal(purchase.action,"purchase");assert.equal(purchase.quantity,10);assert.equal(purchase.unit,"kg");assert.equal(purchase.product.id,"p-rice");assert.equal(purchase.safeToPost,false);
 const sale=parseDukaanVoiceCommand("sell two pieces soap",products);
 assert.equal(sale.action,"sale");assert.equal(sale.quantity,2);assert.equal(sale.product.id,"p-soap");
});

test("Hindi and Marathi voice commands parse quantities, units and product matches",()=>{
 const hindi=parseDukaanVoiceCommand("10 किलो चावल खरीदा",[{id:"r",name:"चावल",base_unit:"kg"}]);
 assert.equal(hindi.action,"purchase");assert.equal(hindi.quantity,10);assert.equal(hindi.unit,"kg");assert.equal(hindi.product.id,"r");
 const marathi=parseDukaanVoiceCommand("पाच किलो तांदूळ खरेदी",[{id:"m",name:"तांदूळ",base_unit:"kg"}]);
 assert.equal(marathi.action,"purchase");assert.equal(marathi.quantity,5);assert.equal(marathi.product.id,"m");
});

test("return intents take precedence over purchase and sale keywords",()=>{
 assert.equal(parseDukaanVoiceCommand("purchase return 1 kg rice",products).action,"purchase_return");
 assert.equal(parseDukaanVoiceCommand("sale return 1 piece soap",products).action,"sale_return");
});

test("unit mismatches require clarification to protect base-unit stock accuracy",()=>{\n const parsed=parseDukaanVoiceCommand("sell 2 kg soap",products);\n assert.equal(parsed.requiresClarification,true);assert.ok(parsed.missing.includes("unit_mismatch"));\n});\n\ntest("unknown or incomplete speech requests clarification and never posts",()=>{
 const parsed=parseDukaanVoiceCommand("please add some rice",products);
 assert.equal(parsed.requiresClarification,true);assert.ok(parsed.missing.includes("quantity"));assert.equal(parsed.safeToPost,false);
});

test("draft creation requires location, supplier or return reason and remains confirmation-gated",()=>{
 const parsed=parseDukaanVoiceCommand("purchase 5 kg rice",products);
 assert.equal(makeDukaanStockDraft(parsed,{}).ok,false);
 const draft=makeDukaanStockDraft(parsed,{locationId:"loc-1",supplierId:"sup-1"});
 assert.equal(draft.ok,true);assert.equal(draft.documentType,"purchase");assert.equal(draft.requiresOwnerConfirmation,true);assert.equal(draft.safeToPost,false);
});
