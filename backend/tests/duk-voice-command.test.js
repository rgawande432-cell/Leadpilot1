import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const voiceUi = readFileSync(new URL("../../ai-dukaan-manager.html", import.meta.url), "utf8");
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

test("unit mismatches require clarification to protect base-unit stock accuracy",()=>{
 const parsed=parseDukaanVoiceCommand("sell 2 kg soap",products);
 assert.equal(parsed.requiresClarification,true);assert.ok(parsed.missing.includes("unit_mismatch"));
});

test("unknown or incomplete speech requests clarification and never posts",()=>{
 const parsed=parseDukaanVoiceCommand("please add some rice",products);
 assert.equal(parsed.requiresClarification,true);assert.ok(parsed.missing.includes("quantity"));assert.equal(parsed.safeToPost,false);
});

test("draft creation requires location, supplier or return reason and remains confirmation-gated",()=>{
 const parsed=parseDukaanVoiceCommand("purchase 5 kg rice",products);
 assert.equal(makeDukaanStockDraft(parsed,{}).ok,false);
 const draft=makeDukaanStockDraft(parsed,{locationId:"loc-1",supplierId:"sup-1"});
 assert.equal(draft.ok,true);assert.equal(draft.documentType,"purchase");assert.equal(draft.requiresOwnerConfirmation,true);assert.equal(draft.safeToPost,false);
});

test("stock adjustment requires an explicit direction and preserves signed quantity",()=>{
 const unclear=parseDukaanVoiceCommand("adjust 3 kg rice",products);
 assert.ok(unclear.missing.includes("adjustment_direction"));
 const increase=parseDukaanVoiceCommand("increase stock 3 kg rice",products);
 assert.equal(increase.action,"adjustment");assert.equal(increase.direction,"increase");
 const increaseDraft=makeDukaanStockDraft(increase,{locationId:"loc-1",reason:"count correction"});
 assert.equal(increaseDraft.lines[0].quantity_delta,3);
 const decrease=parseDukaanVoiceCommand("damaged 2 kg rice",products);
 assert.equal(decrease.action,"adjustment");assert.equal(decrease.direction,"decrease");
 const decreaseDraft=makeDukaanStockDraft(decrease,{locationId:"loc-1",reason:"damaged goods"});
 assert.equal(decreaseDraft.lines[0].quantity_delta,-2);
});

test("voice UI exposes English India, Hindi and Marathi recognition locales",()=>{
 assert.match(voiceUi,/<option value="en-IN">English \(India\)<\/option>/);
 assert.match(voiceUi,/<option value="hi-IN">Hindi<\/option>/);
 assert.match(voiceUi,/<option value="mr-IN">Marathi<\/option>/);
 assert.match(voiceUi,/recognition\.lang=\$\("language"\)\.value/);
});

test("voice UI fails closed until the owner checks explicit confirmation",()=>{
 assert.match(voiceUi,/<input type="checkbox" id="ownerConfirm">/);
 assert.match(voiceUi,/<button class="btn hidden" id="post" disabled>/);
 assert.match(voiceUi,/if\(posting\|\|!draft\|\|!\$\("ownerConfirm"\)\.checked\|\|!user\|\|!business\)return/);
 assert.match(voiceUi,/p_owner_confirmed:true/);
});

test("voice UI has text-entry fallback when browser speech recognition is unavailable",()=>{
 assert.match(voiceUi,/<textarea id="command"/);
 assert.match(voiceUi,/if\(!SR\)\{status\("workStatus","Speech recognition is not supported in this browser\. Type the command instead\."/);
 assert.match(voiceUi,/Microphone error: /);
});

test("voice UI includes mobile viewport and single-column small-screen layout",()=>{
 assert.match(voiceUi,/name="viewport" content="width=device-width,initial-scale=1"/);
 assert.match(voiceUi,/@media\(max-width:650px\)\{\.grid\{grid-template-columns:1fr\}/);
});

test("compound voice commands with conflicting actions or repeated quantities require clarification",()=>{
 const mixed=parseDukaanVoiceCommand("sell 5 kg rice and purchase 2 kg rice",products);
 assert.equal(mixed.action,null);assert.ok(mixed.missing.includes("action_choice"));assert.equal(mixed.safeToPost,false);
 const mixedReturn=parseDukaanVoiceCommand("purchase 2 kg rice and sale return 1 piece soap",products);
 assert.equal(mixedReturn.action,null);assert.ok(mixedReturn.missing.includes("action_choice"));
 const repeated=parseDukaanVoiceCommand("sell 2 kg rice and 2 kg rice",products);
 assert.equal(repeated.quantity,null);assert.ok(repeated.missing.includes("quantity_choice"));assert.equal(repeated.safeToPost,false);
});
test("an explicit unique SKU disambiguates duplicate product names",()=>{
 const catalogue=[{id:"rice-a",name:"Rice",sku:"RICE-A",base_unit:"kg"},{id:"rice-b",name:"Rice",sku:"RICE-B",base_unit:"kg"}];
 const parsed=parseDukaanVoiceCommand("sell 3 kg RICE-B",catalogue);
 assert.equal(parsed.product.id,"rice-b");assert.equal(parsed.requiresClarification,false);
});
test("duplicate matching SKUs and duplicate names never auto-select a product",()=>{
 const duplicateSku=[{id:"a",name:"Rice",sku:"RICE",base_unit:"kg"},{id:"b",name:"Wheat",sku:"RICE",base_unit:"kg"}];
 assert.equal(parseDukaanVoiceCommand("sell 2 kg RICE",duplicateSku).requiresClarification,true);
 const duplicateName=[{id:"a",name:"Rice",sku:"A",base_unit:"kg"},{id:"b",name:"Rice",sku:"B",base_unit:"kg"}];
 assert.ok(parseDukaanVoiceCommand("sell 2 kg rice",duplicateName).missing.includes("product_choice"));
});

test("negated English, Hindi and Marathi commands cannot create stock drafts",()=>{
 for(const phrase of ["do not sell 2 kg rice","don't sell 2 kg rice","never purchase 3 bags cement","2 किलो चावल मत बेचो","2 किलो तांदूळ विकू नका"]){
  const parsed=parseDukaanVoiceCommand(phrase,products);
  assert.ok(parsed.missing.includes("negated_command"),phrase);
  assert.equal(makeDukaanStockDraft(parsed,{locationId:"loc-1",supplierId:"sup-1",reason:"test"}).ok,false,phrase);
 }
});

test("decimal quantities remain intact after punctuation normalization",()=>{
 const parsed=parseDukaanVoiceCommand("sell 1.5 kg rice",products);
 assert.equal(parsed.quantity,1.5);assert.equal(parsed.requiresClarification,false);
});
