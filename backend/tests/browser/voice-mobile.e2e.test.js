import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname, normalize } from "node:path";
import { chromium } from "playwright";

const root = resolve(process.cwd(), "..");
let server, browser, baseUrl;
const supabaseStub = `
window.__rpcCalls=[];window.__functionCalls=[];window.__tableReads=[];window.__tableQueries=[];window.__tableWrites=[];window.__barcodeMappings=[{id:"barcode-ci-1",product_id:"p-en",barcode:"8901234567890",barcode_type:"ean13",created_at:"2026-12-29T10:00:00Z",updated_at:"2026-12-29T10:00:00Z"}];
window.supabase={createClient:()=>({
 auth:{
  getUser:async()=>({data:{user:window.__signedIn?{id:"11111111-1111-4111-8111-111111111111"}:null}}),
  signInWithPassword:async()=>{window.__signedIn=true;return {error:null};},
  signUp:async()=>({error:null}),
  signOut:async()=>{window.__signedIn=false;return {error:null};},
  onAuthStateChange:(cb)=>{window.__authCallback=cb;return {data:{subscription:{unsubscribe(){}}}}}
 },
 functions:{invoke:async(name,options)=>{window.__functionCalls.push({name,options});return {data:window.__buyerDraftResponse||{success:true,drafts:[],safe_to_send:false},error:null};}},
 from:(table)=>{
  window.__tableReads.push(table);
  const filters=[];
  const q={select(){return q;},insert(rows){q.insertRows=rows;window.__tableWrites.push({table,rows,filters});return q;},update(rows){q.updateRows=rows;window.__tableWrites.push({table,update:rows,filters});return q;},delete(){q.deleteRows=true;window.__tableWrites.push({table,delete:true,filters});return q;},eq(column,value){filters.push({column,value});return q;},not(column,operator,value){filters.push({column,operator,value});return q;},order(){return q;},limit(){return q;},range(from,to){q.rangeBounds=[from,to];return q;},single:async()=>({data:{id:"loc-new",name:q.insertRows?.name||"New Location"},error:window.__insertErrors?.[table]?{message:window.__insertErrors[table]}:null}),maybeSingle:async()=>{window.__tableQueries.push({table,filters:[...filters],range:q.rangeBounds||null});return {data:table==="businesses"?{id:"22222222-2222-4222-8222-222222222222",name:"CI Shop"}:table==="duk_stock_balances"?{quantity:3}:table==="duk_sale_reconciliation_summary"?{business_id:"22222222-2222-4222-8222-222222222222",sale_count:1,sale_amount:125,payment_count:1,payments_received:25,refund_count:1,refunds_total:5,net_received:20,outstanding_balance:105,customer_credit:0}:null,error:null};},
   then(resolve){window.__tableQueries.push({table,filters:[...filters],range:q.rangeBounds||null});if(table==="duk_product_barcodes"&&q.insertRows){window.__barcodeMappings=[...(window.__barcodeMappings||[{id:"barcode-ci-1",product_id:"p-en",barcode:"8901234567890",barcode_type:"ean13"}]),...(Array.isArray(q.insertRows)?q.insertRows:[q.insertRows]).map((row,i)=>({id:"barcode-new-"+i,...row}))];}if(table==="duk_product_barcodes"&&q.updateRows){window.__barcodeMappings=(window.__barcodeMappings||[]).map(row=>filters.some(f=>f.column==="id"&&f.value===row.id)?{...row,...q.updateRows}:row);}if(table==="duk_product_barcodes"&&q.deleteRows){window.__barcodeMappings=(window.__barcodeMappings||[]).filter(row=>!filters.some(f=>f.column==="id"&&f.value===row.id));}let data=q.insertRows?(Array.isArray(q.insertRows)?q.insertRows:[q.insertRows]).map((row,i)=>({id:"inserted-"+i,...row})):q.updateRows||q.deleteRows?[]: {
    duk_customers:window.__customers||[],duk_customer_account_statement:window.__customerAccounts||[],duk_customer_account_activity:[{customer_id:"customer-ci-30",event_type:"sale_invoice",event_id:"activity-invoice-31",sale_id:"sale-ci-23",amount:125,occurred_at:"2026-12-25T10:00:00Z",details:"INV-CI-23"},{customer_id:"customer-ci-30",event_type:"payment_received",event_id:"activity-payment-31",sale_id:"sale-ci-23",amount:25,occurred_at:"2026-12-25T10:05:00Z",details:"UPI · PAY-CI-26"}],duk_low_stock_alerts:[{business_id:"22222222-2222-4222-8222-222222222222",product_id:"p-en",product_name:"Rice",base_unit:"kg",location_id:"loc-1",location_name:"Main Shop",available_quantity:3,alert_threshold:5,suggested_reorder_quantity:2}],
    duk_low_stock_acknowledgements:window.__acknowledged?[{id:"ack-22",product_id:"p-en",location_id:"loc-1",available_quantity:3,alert_threshold:5,acknowledged_at:"2026-12-25T10:00:00Z"}]:[],
    duk_products:[
     {id:"p-en",name:"Rice",sku:"R-1",base_unit:"kg",cost_price:100,selling_price:150,reorder_level:5},
     {id:"p-hi",name:"चावल",base_unit:"kg",cost_price:100,selling_price:150,reorder_level:0},
     {id:"p-mr",name:"तांदूळ",base_unit:"kg",cost_price:100,selling_price:150,reorder_level:0}
    ],
    duk_inventory_locations:[{id:"loc-1",name:"Main Shop"},{id:"loc-2",name:"Warehouse"}],
    duk_suppliers:[{id:"sup-1",name:"CI Supplier"}],
    duk_purchases:[],duk_sales:[],
    duk_stock_balances:[
     {product_id:"p-en",location_id:"loc-1",quantity:3,updated_at:"2026-12-24T10:00:00Z"},
     {product_id:"p-hi",location_id:"loc-1",quantity:0,updated_at:"2026-12-24T10:00:00Z"}
    ],
    duk_stock_movements:[{product_id:"p-en",location_id:"loc-1",movement_type:"purchase",quantity_delta:10,unit:"kg",created_at:"2026-12-24T10:00:00Z"}],
    duk_product_barcodes:window.__barcodeMappings||[{id:"barcode-ci-1",product_id:"p-en",barcode:"8901234567890",barcode_type:"ean13",created_at:"2026-12-29T10:00:00Z",updated_at:"2026-12-29T10:00:00Z"}],duk_product_barcode_audit:window.__barcodeAudit||[],
    duk_reorder_recommendations:window.__reorderRecommendations||[],
    duk_purchase_orders:[{id:"po-1",supplier_id:"sup-1",status:window.__purchaseOrderStatus||"sent",subtotal:1000,expected_delivery_date:"2026-12-30",created_at:"2026-12-24"}],
    duk_purchase_order_items:[{id:"poi-1",purchase_order_id:"po-1",product_id:"p-en",ordered_quantity:10,received_quantity:2,unit_cost:100}],
    duk_purchase_order_status_events:[
     {id:"po-event-1",purchase_order_id:"po-1",from_status:null,to_status:"draft",occurred_at:"2026-12-24T10:00:00Z"},
     {id:"po-event-2",purchase_order_id:"po-1",from_status:"draft",to_status:"approved",occurred_at:"2026-12-24T10:01:00Z"},
     {id:"po-event-3",purchase_order_id:"po-1",from_status:"approved",to_status:"sent",occurred_at:"2026-12-24T10:02:00Z"}
    ],
    duk_purchase_order_receipt_events:[
     {id:"receipt-event-1",purchase_order_id:"po-1",receipt_id:"receipt-ci-1",purchase_id:"purchase-ci-1",supplier_invoice_reference:"SUP-INV-001",occurred_at:"2026-12-24T10:03:00Z"}
    ],
    duk_sales_return_events:[{id:"sale-return-event-1",return_id:"return-ci-1",sale_id:"sale-ci-1",reason:"Customer returned damaged item",stock_transaction_id:"stock-return-ci-1",occurred_at:"2026-12-24T10:04:00Z"}],
    duk_purchase_return_events:[{id:"purchase-return-event-22",return_id:"purchase-return-ci-22",purchase_id:"purchase-ci-22",reason:"Supplier sent damaged material",stock_transaction_id:"stock-return-ci-22",actor_user_id:"11111111-1111-4111-8111-111111111111",occurred_at:"2026-12-24T10:07:00Z"}],
    duk_supplier_tracking:[{supplier_id:"sup-1",supplier_name:"CI Supplier",posted_purchase_count:1,total_purchased:200,last_purchase_at:null,open_order_count:1,open_order_value:800,partially_received_order_count:1,received_order_count:0,last_received_at:null}],
    duk_sales_returns:window.__returnFixture?[{id:"return-ci-45",sale_id:"sale-ci-45",location_id:"loc-1",reason:"Customer return",stock_transaction_id:"stock-return-ci-45",created_at:"2026-12-29T10:00:00Z"}]:[],
    duk_sales_return_items:window.__returnFixture?[{id:"return-item-ci-45",return_id:"return-ci-45",product_id:"p-en",quantity:2,original_sale_item_id:"sale-item-ci-45"}]:[],
    duk_expiry_lot_allocations:window.__returnFixture?[{id:"allocation-ci-45",sale_id:"sale-ci-45",sale_item_id:"sale-item-ci-45",lot_id:"lot-ci-45",product_id:"p-en",location_id:"loc-1",lot_code:"B45-LOT-01",expires_on:window.__returnExpired?"2026-12-28":"2027-06-30",quantity:2}]:[{sale_id:"sale-ci-15",lot_code:"BATCH-15-A",expires_on:"2027-06-30",quantity:2,allocated_at:"2026-12-24T10:00:00Z"}],
    duk_sales_return_lot_dispositions:window.__returnDispositions||(window.__returnQuarantine?[{id:"quarantine-ci-46",return_id:"return-ci-45",return_item_id:"return-item-ci-45",sale_id:"sale-ci-45",sale_item_id:"sale-item-ci-45",allocation_id:"allocation-ci-45",lot_id:"lot-ci-45",product_id:"p-en",location_id:"loc-1",quantity:1,disposition:"quarantine",reason:"Packaging opened",occurred_at:"2026-12-29T10:05:00Z"}]:[]),
    duk_sales_return_quarantine_resolutions:window.__quarantineResolutions||[],
    duk_return_quarantine_alerts:window.__countQuarantineAlerts||window.__quarantineAlerts||[],
    duk_expiry_lots:window.__countLots||(window.__returnFixture?[{id:"lot-ci-45",lot_code:"B45-LOT-01",product_id:"p-en",location_id:"loc-1",expires_on:window.__returnExpired?"2026-12-28":"2027-06-30",remaining_quantity:0,received_quantity:2}]:[]),
    
    duk_stock_transfer_events:[{id:"transfer-event-20",transfer_id:"transfer-ci-20",source_location_id:"loc-source-20",destination_location_id:"loc-dest-20",source_transaction_id:"tx-out-20",destination_transaction_id:"tx-in-20",actor_user_id:"11111111-1111-4111-8111-111111111111",occurred_at:"2026-12-24T10:05:00Z"}],
    duk_stock_adjustment_events:[{id:"adjust-event-21",adjustment_id:"adjustment-ci-21",location_id:"loc-adjust-21",stock_transaction_id:"tx-adjust-21",reason:"Damaged during handling",actor_user_id:"11111111-1111-4111-8111-111111111111",occurred_at:"2026-12-24T10:06:00Z"}],
    duk_sale_events:[{id:"sale-event-23",sale_id:"sale-ci-23",stock_transaction_id:"tx-sale-23",actor_user_id:"11111111-1111-4111-8111-111111111111",occurred_at:"2026-12-25T10:08:00Z"}],
    duk_sale_event_items:[{id:"sale-line-event-24",sale_id:"sale-ci-23",line_no:1,product_id:"p-en",quantity:1,unit_price:125,line_total:125}],
    duk_sale_event_headers:[{id:"sale-header-event-25",sale_id:"sale-ci-23",location_id:"loc-1",invoice_number:"INV-CI-25",document_date:"2026-12-25",subtotal:125,captured_at:"2026-12-25T10:08:00Z"}],
    duk_sales:[{id:"sale-ci-23",invoice_number:"INV-CI-25",document_date:"2026-12-25",subtotal:125,stock_transaction_id:"tx-sale-23",customer_id:null}],
    duk_sale_payment_events:[{id:"payment-ci-26",sale_id:"sale-ci-23",amount:25,payment_method:"upi",reference:"UPI-CI-26",actor_user_id:"11111111-1111-4111-8111-111111111111",occurred_at:"2026-12-25T10:09:00Z"}],
    duk_sale_payment_refund_events:[{id:"refund-ci-27",payment_id:"payment-ci-26",sale_id:"sale-ci-23",amount:5,reason:"Customer returned one item",reference:"REFUND-CI-27",actor_user_id:"11111111-1111-4111-8111-111111111111",occurred_at:"2026-12-25T10:10:00Z"}],
    duk_sale_reconciliation_summary:[{business_id:"22222222-2222-4222-8222-222222222222",sale_count:1,sale_amount:125,payment_count:1,payments_received:25,refund_count:1,refunds_total:5,net_received:20,outstanding_balance:105,customer_credit:0}],
    duk_sale_reconciliation_by_sale:[{business_id:"22222222-2222-4222-8222-222222222222",sale_id:"sale-ci-23",invoice_number:"INV-CI-23",document_date:"2026-12-25",subtotal:125,captured_at:"2026-12-25T10:00:00Z",payment_count:1,payments_received:25,refund_count:1,refunds_total:5,net_received:20,outstanding_balance:105,customer_credit:0}],
    duk_customer_collection_worklist:[{business_id:"22222222-2222-4222-8222-222222222222",customer_id:"customer-ci-30",display_name:"CI Customer",sale_id:"sale-ci-23",invoice_number:"INV-CI-23",document_date:"2026-11-13",invoice_total:125,payment_count:1,payments_received:25,refund_count:1,refunds_total:5,net_received:20,outstanding_balance:105,age_days:42,aging_bucket:"31-60"}],duk_customer_collection_followups:[],
    duk_customer_collection_promise_forecast:[{business_id:"22222222-2222-4222-8222-222222222222",promised_date:"2026-12-26",promise_status:"upcoming",promise_count:1,expected_collection_amount:30}],
    duk_customer_collection_promise_exposure:[{business_id:"22222222-2222-4222-8222-222222222222",customer_id:"customer-ci-30",display_name:"CI Customer",promise_count:1,overdue_promises:0,promised_invoice_count:1,open_invoice_count:1,outstanding_balance:105,promised_amount:30,overdue_promised_amount:0,next_promise_date:"2026-12-26"}],
    duk_customer_collection_priority:[{business_id:"22222222-2222-4222-8222-222222222222",customer_id:"customer-ci-30",display_name:"CI Customer",open_invoice_count:1,total_outstanding:105,oldest_open_invoice_age_days:42,overdue_promise_count:0,overdue_promise_amount:0,next_promise_date:"2026-12-26",priority_band:"medium",suggested_next_step:"Share the account statement for customer review"}],
    duk_customer_collection_promise_lateness:[{business_id:"22222222-2222-4222-8222-222222222222",promise_status:"upcoming",lateness_band:"not_overdue",promise_count:1,customer_count:1,promised_exposure:50,outstanding_balance:105}],
    duk_customer_collection_promise_recovery_queue:[{business_id:"22222222-2222-4222-8222-222222222222",followup_id:"followup-overdue-43",sale_id:"sale-ci-23",customer_id:"customer-ci-30",display_name:"CI Customer",invoice_number:"INV-CI-23",promised_date:"2026-12-20",promised_amount:50,note:"Customer requested a revised date",outstanding_balance:105,days_past_promise:5,recovery_band:"overdue_1_7_days",recoverable_promise_amount:50,suggested_manual_step:"Check whether the customer needs the invoice statement or payment details"}],
    duk_customer_collection_promise_recovery_summary:[{business_id:"22222222-2222-4222-8222-222222222222",recovery_band:"overdue_1_7_days",overdue_promise_count:1,affected_customer_count:1,recoverable_exposure:50,max_days_past_promise:5,oldest_promised_date:"2026-12-20"}],
    duk_customer_collection_priority_summary:[{business_id:"22222222-2222-4222-8222-222222222222",priority_band:"medium",customer_count:1,open_invoice_count:1,total_outstanding:105,overdue_promise_count:0,overdue_promise_amount:0,oldest_open_invoice_age_days:42}],
    duk_customer_collection_promise_portfolio:[{business_id:"22222222-2222-4222-8222-222222222222",total_promises:1,overdue_promises:0,due_today_promises:0,upcoming_promises:1,settled_promises:0,overdue_promised_amount:0,due_today_promised_amount:0,upcoming_promised_amount:50,settled_promised_amount:0,next_promise_date:"2026-12-26"}],
    duk_customer_collection_followup_status:[{business_id:"22222222-2222-4222-8222-222222222222",followup_id:"followup-ci-35",sale_id:"sale-ci-23",customer_id:"customer-ci-30",display_name:"CI Customer",invoice_number:"INV-CI-23",promised_date:"2026-12-26",promised_amount:50,note:"Customer agreed to pay next week",occurred_at:"2026-12-25T10:00:00Z",outstanding_balance:105,promise_status:"upcoming",days_past_promise:0}]
   }[table]||[];if(table==="duk_stock_balances"&&window.__largeBalanceCount)data=Array.from({length:window.__largeBalanceCount},(_,i)=>({product_id:"p-en",location_id:"loc-1",quantity:1,updated_at:"2026-12-24T10:00:00Z"}));const pageData=Array.isArray(data)&&q.rangeBounds?data.slice(q.rangeBounds[0],q.rangeBounds[1]+1):data;return Promise.resolve({data:pageData,error:window.__insertErrors?.[table]?{message:window.__insertErrors[table]}:window.__tableErrors?.[table]?{message:window.__tableErrors[table]}:null}).then(resolve);}
  };return q;
 },
 rpc:async(name,args)=>{window.__rpcCalls.push({name,args});if(window.__rpcDelay)await new Promise(r=>setTimeout(r,window.__rpcDelay));if(window.__rpcError)return {data:null,error:{message:window.__rpcError}};if(window.__rpcReject?.[name]){if(window.__rpcCommitThenReject?.[name])window.__purchaseOrderStatus=window.__rpcCommitThenReject[name];throw new Error(window.__rpcReject[name]);}if(name==="duk_acknowledge_low_stock_alert"){window.__acknowledged=true;return {data:{success:true,duplicate:false,acknowledgement_id:"ack-22"},error:null};}if(name==="duk_assign_sale_customer")return {data:{success:true,duplicate:false,event_id:"customer-event-ci-30"},error:null};if(name==="duk_record_customer_collection_followup")return {data:{success:true,duplicate:false,followup_id:"followup-ci-35"},error:null};if(name==="duk_dispose_sales_return_lot"){window.__returnDispositions=[...(window.__returnDispositions||[]),{id:"disposition-ci-45-"+window.__rpcCalls.length,return_item_id:args.p_return_item_id,allocation_id:args.p_allocation_id,quantity:args.p_quantity,disposition:args.p_disposition,occurred_at:"2026-12-29T10:05:00Z"}];return {data:{success:true,duplicate:false,disposition_id:"disposition-ci-45",disposition:args.p_disposition,quantity:args.p_quantity},error:null};}if(name==="duk_resolve_sales_return_quarantine"){window.__quarantineResolutions=[...(window.__quarantineResolutions||[]),{id:"resolution-ci-46-"+window.__rpcCalls.length,disposition_id:args.p_disposition_id,quantity:args.p_quantity,resolution:args.p_resolution,occurred_at:"2026-12-30T10:05:00Z"}];return {data:{success:true,duplicate:false,resolution_id:"resolution-ci-46",resolution:args.p_resolution,quantity:args.p_quantity},error:null};}if(name==="duk_post_stock_count_quarantine_aware")return {data:window.__countConflict?{success:false,conflict:true,current_gross_quantity:3,current_quarantined_quantity:1}:{success:true,duplicate:false,no_change:false,transaction_id:"count-stock-ci-1",gross_quantity:2.5,quarantined_quantity:1,saleable_quantity:1.5},error:null};if(name==="duk_record_sale_payment")return {data:{success:true,duplicate:false,payment_id:"payment-ci-26-new",paid_total:50,remaining:75},error:null};if(name==="duk_record_sale_payment_refund")return {data:{success:true,duplicate:false,refund_id:"refund-ci-27-new",refunded_total:10,remaining:15},error:null};return {data:name==="duk_post_inventory_document"?{success:true,duplicate:false,document_id:"purchase-ocr-1"}:name==="duk_receive_purchase_order"?(window.__receiptResponse||{status:"partially_received",receipt_id:"receipt-ci-1"}):name==="duk_post_stock_transfer"?{success:true,duplicate:false,transfer_id:"transfer-ci-1"}:name==="duk_register_expiry_lot"?{success:true,duplicate:false,lot_id:"expiry-lot-ci-1"}:name==="duk_post_stock_count"?(window.__countConflict?{success:false,conflict:true,current_quantity:4,message:"Stock changed after this count was prepared."}:{success:true,duplicate:false,no_change:false,transaction_id:"count-stock-ci-1",current_quantity:5}):{stock_transaction_id:"stock-ci-1"},error:null};}
})};
`;

test.before(async()=>{
 server=createServer(async(req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,"http://localhost").pathname);
  if(pathname==="/__supabase_stub.js"){res.writeHead(200,{"content-type":"application/javascript"});res.end(supabaseStub);return;}
  const file=normalize(resolve(root,"."+pathname));
  if(!file.startsWith(root)){res.writeHead(403);res.end();return;}
  try{const body=await readFile(file);const ext=extname(file);res.writeHead(200,{"content-type":ext===".js"||ext===".mjs"?"application/javascript":ext===".html"?"text/html":"text/plain"});res.end(body);}
  catch{res.writeHead(404);res.end("not found");}
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 baseUrl=`http://127.0.0.1:${server.address().port}`;
 browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
});
test.after(async()=>{await browser?.close();await new Promise(r=>server?.close(r));});

async function signedInPage(initScript=""){
 const page=await browser.newPage({viewport:{width:393,height:873},deviceScaleFactor:2.75,isMobile:true,hasTouch:true});
 await page.route("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2",route=>route.fulfill({status:200,contentType:"application/javascript",body:supabaseStub}));
 if(initScript) await page.addInitScript(initScript);
 await page.goto(baseUrl+"/ai-dukaan-manager.html");
 await page.waitForFunction(()=>typeof document.querySelector("#login")?.onclick==="function");
 await page.locator("#email").fill("owner@example.test");
 await page.locator("#password").fill("test-only-password");
 await page.locator("#login").click();
 await page.locator("#assistant").waitFor({state:"visible"});
 await page.locator("#supplier").selectOption("sup-1");
 return page;
}


test("Android-sized procurement displays immutable goods receipt history with invoice references and tenant-scoped reads",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#purchaseOrderResults").textContent.includes("SUP-INV-001"));
 const row=page.locator("#purchaseOrderResults .field").first();
 assert.match(await row.innerText(),/Goods receipts: SUP-INV-001/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_purchase_order_receipt_events"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_purchase_order_receipt_events")),false);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized procurement displays immutable purchase-order status history with tenant-scoped reads",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#purchaseOrderResults").textContent.includes("Status history: draft"));
 const row=page.locator("#purchaseOrderResults .field").first();
 assert.match(await row.innerText(),/Status history: draft → approved → sent/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_purchase_order_status_events"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_purchase_order_status_events")),false);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized physical stock count requires owner confirmation and posts only the scoped variance",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#countProduct").options.length>0&&document.querySelector("#countLocation").options.length>0);
 await page.locator("#countProduct").selectOption("p-en");
 await page.locator("#countLocation").selectOption("loc-1");
 await page.locator("#countQuantity").fill("5");
 await page.locator("#prepareCount").click();
 await page.waitForFunction(()=>document.querySelector("#countPreview").textContent.includes("Variance: +2"));
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 assert.equal(await page.locator("#postCount").isEnabled(),false);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_stock_balances"));
 assert.ok(reads.some(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 await page.locator("#countOwnerConfirm").check();
 await page.locator("#postCount").click();
 await page.waitForFunction(()=>window.__rpcCalls.some(x=>x.name==="duk_post_stock_count_quarantine_aware"));
 const call=await page.evaluate(()=>window.__rpcCalls.find(x=>x.name==="duk_post_stock_count_quarantine_aware"));
 assert.equal(call.args.p_business_id,"22222222-2222-4222-8222-222222222222");
 assert.equal(call.args.p_product_id,"p-en");
 assert.equal(call.args.p_location_id,"loc-1");
 assert.equal(call.args.p_expected_gross_quantity,3);
 assert.equal(call.args.p_expected_quarantined_quantity,0);
  assert.equal(call.args.p_counted_quantity,5);
  assert.equal(call.args.p_lot_id,null);
  assert.equal(call.args.p_expected_lot_quantity,null);
 assert.match(call.args.p_idempotency_key,/^[0-9a-f-]{36}$/);
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_stock_balances"||x.table==="duk_stock_movements")),false);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});


test("Android-sized stale physical count is rejected and asks the owner to recount",async()=>{
 const page=await signedInPage(`window.__countConflict=true;`);
 await page.waitForFunction(()=>document.querySelector("#countProduct").options.length>0&&document.querySelector("#countLocation").options.length>0);
 await page.locator("#countProduct").selectOption("p-en");
 await page.locator("#countLocation").selectOption("loc-1");
 await page.locator("#countQuantity").fill("5");
 await page.locator("#prepareCount").click();
 await page.waitForFunction(()=>document.querySelector("#countPreview").textContent.includes("Variance: +2"));
 await page.locator("#countOwnerConfirm").check();
 await page.locator("#postCount").click();
 await page.waitForFunction(()=>window.__rpcCalls.some(x=>x.name==="duk_post_stock_count_quarantine_aware"));
 await page.waitForFunction(()=>document.querySelector("#countStatus").textContent.includes("Stock, quarantine or lot changed after this count"));
 assert.equal(await page.locator("#postCount").isVisible(),false);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized expiry-lot registration uses the owner-checked idempotent RPC and never writes the lot table directly",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#expiryProduct").options.length>0&&document.querySelector("#expiryLocation").options.length>0);
 await page.locator("#expiryProduct").selectOption("p-en");
 await page.locator("#expiryLocation").selectOption("loc-1");
 await page.locator("#expiryLotCode").fill("MOBILE-LOT-14");
 await page.locator("#expiryQuantity").fill("12");
 await page.locator("#expiryDate").fill("2027-12-31");
 await page.locator("#saveExpiryLot").click();
 await page.waitForFunction(()=>window.__rpcCalls.some(x=>x.name==="duk_register_expiry_lot"));
 const call=await page.evaluate(()=>window.__rpcCalls.find(x=>x.name==="duk_register_expiry_lot"));
 assert.deepEqual(call.args,{
  p_business_id:"22222222-2222-4222-8222-222222222222",
  p_product_id:"p-en",
  p_location_id:"loc-1",
  p_lot_code:"MOBILE-LOT-14",
  p_received_quantity:12,
  p_expires_on:"2027-12-31",
  p_notes:""
 });
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_expiry_lots")),false);
 assert.match(await page.locator("#intelligenceStatus").innerText(),/Expiry lot saved/);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized procurement UI posts an owner-confirmed partial PO receipt",async()=>{
 const page=await signedInPage();
 page.on("dialog",dialog=>dialog.accept());
 await page.locator("#refreshProcurement").click();
 await page.waitForFunction(()=>document.querySelector("#procurementStatus").textContent.includes("purchase orders"));
 const receive=page.getByRole("button",{name:"Receive selected quantities"}).first();
 await receive.scrollIntoViewIfNeeded();
 const qty=page.getByLabel("Receive quantity for Rice");
 await qty.fill("3");
 await page.getByLabel("Supplier lot code for Rice").fill("MOBILE-LOT-PO-001");
 await page.getByLabel("Expiry date for Rice").fill("2027-12-31");
 await page.getByLabel("Supplier invoice reference").fill("MOBILE-INV-001");
 await receive.click();
 await page.waitForFunction(()=>window.__rpcCalls.some(x=>x.name==="duk_receive_purchase_order"));
 const call=await page.evaluate(()=>window.__rpcCalls.find(x=>x.name==="duk_receive_purchase_order"));
 assert.equal(call.args.p_business_id,"22222222-2222-4222-8222-222222222222");
 assert.equal(call.args.p_owner_confirmed,true);
 assert.equal(call.args.p_supplier_invoice_reference,"MOBILE-INV-001");
 assert.equal(call.args.p_lines[0].quantity_received,3);
 assert.equal(call.args.p_lines[0].purchase_order_item_id,"poi-1");
 assert.equal(call.args.p_lines[0].lot_code,"MOBILE-LOT-PO-001");
 assert.equal(call.args.p_lines[0].expires_on,"2027-12-31");
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized procurement UI posts the final remaining PO quantity and reports fully received",async()=>{
 const page=await signedInPage();
 page.on("dialog",dialog=>dialog.accept());
 await page.evaluate(()=>{window.__receiptResponse={status:"received",receipt_id:"receipt-ci-final"};});
 await page.locator("#refreshProcurement").click();
 await page.waitForFunction(()=>document.querySelector("#procurementStatus").textContent.includes("purchase orders"));
 const receive=page.getByRole("button",{name:"Receive selected quantities"}).first();
 await receive.scrollIntoViewIfNeeded();
 await page.getByLabel("Receive quantity for Rice").fill("8");
 await page.getByLabel("Supplier lot code for Rice").fill("MOBILE-LOT-PO-FINAL");
 await page.getByLabel("Expiry date for Rice").fill("2027-12-31");
 await page.getByLabel("Supplier invoice reference").fill("MOBILE-INV-FINAL");
 await page.evaluate(()=>{window.__receiptPostedText="";const node=document.querySelector("#procurementStatus");const capture=()=>{if(node.textContent.includes("Receipt posted"))window.__receiptPostedText=node.textContent;};new MutationObserver(capture).observe(node,{childList:true,subtree:true,characterData:true});capture();});
 await receive.click();
 await page.waitForFunction(()=>window.__rpcCalls.some(x=>x.name==="duk_receive_purchase_order"));
 const call=await page.evaluate(()=>window.__rpcCalls.find(x=>x.name==="duk_receive_purchase_order"));
 await page.waitForFunction(()=>window.__receiptPostedText.includes("Receipt posted"));
 assert.equal(call.args.p_owner_confirmed,true);
 assert.equal(call.args.p_lines[0].quantity_received,8);
 assert.equal(call.args.p_supplier_invoice_reference,"MOBILE-INV-FINAL");
 assert.match(await page.locator("#procurementStatus").innerText(),/Stock ledger, balances and supplied expiry lots updated/);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized UI selects all supported language locales and parses localized commands",async()=>{
 const page=await signedInPage();
 for(const [locale,command] of [["en-IN","purchase 10 kg rice"],["hi-IN","10 किलो चावल खरीदा"],["mr-IN","पाच किलो तांदूळ खरेदी"]]){
  await page.locator("#language").selectOption(locale);
  await page.locator("#command").fill(command);
  await page.locator("#parse").click();
  await page.locator("#preview").waitFor({state:"visible"});
  assert.match(await page.locator("#preview").innerText(),/Review before stock update/);
  assert.equal(await page.locator("#post").isEnabled(),false);
  await page.locator("#cancel").click();
 }
 const dimensions=await page.evaluate(()=>({width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,columns:getComputedStyle(document.querySelector(".grid")).gridTemplateColumns}));
 assert.equal(dimensions.width,393);
 assert.equal(dimensions.scrollWidth,393);
 assert.equal(dimensions.columns.split(" ").length,1);
 await page.close();
});

test("no RPC occurs until the owner checks confirmation and presses post",async()=>{
 const page=await signedInPage();
 await page.locator("#command").fill("purchase 10 kg rice");
 await page.locator("#parse").click();
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 assert.equal(await page.locator("#post").isEnabled(),false);
 await page.locator("#ownerConfirm").check();
 assert.equal(await page.locator("#post").isEnabled(),true);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 await page.locator("#post").click();
 await page.waitForFunction(()=>window.__rpcCalls.length===1);
 const call=await page.evaluate(()=>window.__rpcCalls[0]);
 assert.equal(call.name,"duk_post_inventory_document");
 assert.equal(call.args.p_owner_confirmed,true);
 await page.close();
});

test("unsupported microphone exposes working typed-command fallback",async()=>{
 const page=await signedInPage(`Object.defineProperty(window,"SpeechRecognition",{configurable:true,value:undefined});Object.defineProperty(window,"webkitSpeechRecognition",{configurable:true,value:undefined});`);
 await page.locator("#listen").click();
 assert.match(await page.locator("#workStatus").innerText(),/not supported.*Type the command instead/i);
 await page.locator("#command").fill("purchase 10 kg rice");
 await page.locator("#parse").click();
 assert.match(await page.locator("#preview").innerText(),/Review before stock update/);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 await page.close();
});

test("microphone error is announced and typed fallback remains usable",async()=>{
 const page=await signedInPage(`class MockRecognition{start(){this.onerror?.({error:"not-allowed"});}stop(){}};window.SpeechRecognition=MockRecognition;`);
 await page.locator("#listen").click();
 assert.match(await page.locator("#workStatus").innerText(),/Microphone error: not-allowed/);
 await page.locator("#command").fill("10 किलो चावल खरीदा");
 await page.locator("#parse").click();
 assert.match(await page.locator("#preview").innerText(),/Review before stock update/);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 await page.close();
});


test("repeated confirmation clicks submit only one RPC while the first request is pending",async()=>{
 const page=await signedInPage();
 await page.locator("#command").fill("purchase 10 kg rice");
 await page.locator("#parse").click();
 await page.locator("#ownerConfirm").check();
 await page.evaluate(()=>window.__rpcDelay=250);
 await page.locator("#post").click();
 await page.evaluate(()=>document.querySelector("#post").dispatchEvent(new MouseEvent("click",{bubbles:true})));
 await page.waitForFunction(()=>window.__rpcCalls.length===1);
 await page.waitForTimeout(300);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),1);
 await page.close();
});

test("session change between draft and confirmation blocks all stock mutation",async()=>{
 const page=await signedInPage();
 await page.locator("#command").fill("purchase 10 kg rice");
 await page.locator("#parse").click();
 await page.locator("#ownerConfirm").check();
 await page.evaluate(()=>{window.__signedIn=false;});
 await page.locator("#post").click({force:true});
 await page.waitForTimeout(100);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 assert.match(await page.locator("#workStatus").innerText(),/Session changed|sign in/i);
 await page.close();
});

test("network failure is visible, preserves the draft and never reports success",async()=>{
 const page=await signedInPage();
 await page.locator("#command").fill("purchase 10 kg rice");
 await page.locator("#parse").click();
 await page.locator("#ownerConfirm").check();
 await page.evaluate(()=>window.__rpcError="simulated offline");
 await page.locator("#post").click();
 await page.waitForFunction(()=>document.querySelector("#workStatus").textContent.includes("simulated offline"));
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),1);
 assert.match(await page.locator("#workStatus").innerText(),/Stock was not updated/);
 assert.equal(await page.locator("#post").isEnabled(),true);
 assert.match(await page.locator("#preview").innerText(),/Review before stock update/);
 await page.close();
});

test("speech interruption stops the prior recognition session without posting",async()=>{
 const page=await signedInPage(`window.__recognitions=[];class MockRecognition{start(){window.__recognitions.push(this);this.onstart?.();}stop(){this.onend?.();}};window.SpeechRecognition=MockRecognition;`);
 await page.locator("#listen").click();
 await page.locator("#listen").click();
 assert.equal(await page.evaluate(()=>window.__recognitions.length),2);
 assert.equal(await page.evaluate(()=>window.__recognitions[0].onend!==null),true);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 await page.close();
});


test("invoice OCR on Android-sized screen requires owner review and never posts stock",async()=>{
 const page=await signedInPage();
 await page.route("https://cdn.jsdelivr.net/npm/tesseract.js@6/dist/tesseract.esm.min.js",route=>route.fulfill({
  status:200,contentType:"application/javascript",
  body:'export async function createWorker(lang){window.__ocrLanguage=lang;return {recognize:async()=>({data:{text:"बिल नंबर: INV-1\\nचावल २ किलो @ ५०"}}),terminate:async()=>{}};}'
 }));
 await page.locator("#invoiceLanguage").selectOption("hin+eng");
 await page.locator("#invoiceImage").setInputFiles({name:"invoice.jpg",mimeType:"image/jpeg",buffer:Buffer.from("test-image")});
 await page.locator("#runOcr").click();
 await page.locator("#invoiceReview").waitFor({state:"visible"});
 assert.equal(await page.evaluate(()=>window.__ocrLanguage),"hin+eng");
 assert.match(await page.locator("#invoiceReview").innerText(),/Invoice draft/);
 assert.equal(await page.locator("#invoiceReview select").inputValue(),"p-hi");
 assert.match(await page.locator("#invoiceReview").innerText(),/चावल/);
 assert.equal(await page.locator("#invoiceOwnerConfirm").isChecked(),false);
 assert.equal(await page.locator("#postInvoicePurchase").isEnabled(),false);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 await page.locator("#invoiceDocumentDate").fill("2026-12-29");
 await page.locator("#invoiceOwnerConfirm").check();
 assert.match(await page.locator("#invoiceApproval").innerText(),/Invoice review passed/);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 await page.locator("#postInvoicePurchase").click();
 await page.waitForFunction(()=>window.__rpcCalls.some(call=>call.name==="duk_post_inventory_document"));
 const invoiceCall=await page.evaluate(()=>window.__rpcCalls.find(call=>call.name==="duk_post_inventory_document"));
 assert.equal(invoiceCall.args.p_document_type,"purchase");
 assert.equal(invoiceCall.args.p_supplier_id,"sup-1");
 assert.equal(invoiceCall.args.p_lines[0].product_id,"p-hi");
 assert.equal(invoiceCall.args.p_lines[0].quantity,2);
 assert.equal(invoiceCall.args.p_lines[0].unit_cost,50);
 assert.equal(invoiceCall.args.p_owner_confirmed,true);
 assert.equal(await page.evaluate(()=>window.__tableWrites.length),0);
 await page.close();
});

test("manual barcode lookup stays inside the signed-in shop and never posts stock",async()=>{
 const page=await signedInPage();
 await page.locator("#manualBarcode").fill("8901234567890");
 await page.locator("#lookupBarcode").click();
 await page.waitForFunction(()=>document.querySelector("#barcodeStatus").textContent.includes("Catalogue match"));
 assert.match(await page.locator("#barcodeStatus").innerText(),/Rice/);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 const dimensions=await page.evaluate(()=>({width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth}));
 assert.equal(dimensions.width,393);assert.equal(dimensions.scrollWidth,393);
 await page.close();
});


test("rear-camera barcode scan detects one code, releases camera and requires manual owner lookup",async()=>{
 const page=await signedInPage(`
  window.__cameraStopped=false;window.__cameraRequested=false;
  Object.defineProperty(navigator,"mediaDevices",{configurable:true,value:{getUserMedia:async constraints=>{window.__cameraRequested=constraints.video.facingMode.ideal==="environment";return {getTracks:()=>[{stop:()=>{window.__cameraStopped=true;}}]};}}});
  let streamValue=null;Object.defineProperty(HTMLMediaElement.prototype,"srcObject",{configurable:true,get(){return streamValue;},set(v){streamValue=v;}});
  HTMLMediaElement.prototype.play=async()=>{};
  Object.defineProperty(HTMLVideoElement.prototype,"readyState",{configurable:true,get(){return 2;}});
  window.BarcodeDetector=class{constructor(options){window.__barcodeFormats=options.formats;}async detect(){return [{rawValue:"8901234567890"}];}};
 `);
 await page.locator("#startBarcode").click();
 await page.waitForFunction(()=>document.querySelector("#manualBarcode").value==="8901234567890");
 assert.equal(await page.evaluate(()=>window.__cameraRequested),true);
 assert.match(await page.locator("#barcodeStatus").innerText(),/Barcode detected/);
 assert.equal(await page.evaluate(()=>window.__cameraStopped),true);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 await page.locator("#lookupBarcode").click();
 await page.waitForFunction(()=>document.querySelector("#barcodeStatus").textContent.includes("Catalogue match"));
 assert.match(await page.locator("#barcodeStatus").innerText(),/Rice/);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 await page.close();
});

test("Android-sized PO receiving submits partial quantity, invoice reference and owner confirmation",async()=>{
 const page=await signedInPage();
 page.on("dialog",dialog=>dialog.accept());
 await page.getByRole("button",{name:"Receive selected quantities"}).waitFor();
 const qty=page.getByLabel("Receive quantity for Rice");
 await qty.fill("3");
 await page.getByLabel("Supplier lot code for Rice").fill("MOBILE-LOT-PO-002");
 await page.getByLabel("Expiry date for Rice").fill("2027-11-30");
 await page.getByLabel("Supplier invoice reference").fill("SUP-INV-MOBILE-1");
 await page.getByRole("button",{name:"Receive selected quantities"}).click();
 await page.waitForFunction(()=>window.__rpcCalls.some(x=>x.name==="duk_receive_purchase_order"));
 const call=await page.evaluate(()=>window.__rpcCalls.find(x=>x.name==="duk_receive_purchase_order"));
 assert.equal(call.args.p_owner_confirmed,true);
 assert.equal(call.args.p_supplier_invoice_reference,"SUP-INV-MOBILE-1");
 assert.equal(call.args.p_lines[0].purchase_order_item_id,"poi-1");
 assert.equal(call.args.p_lines[0].quantity_received,3);
 assert.equal(call.args.p_lines[0].lot_code,"MOBILE-LOT-PO-002");
 assert.equal(call.args.p_lines[0].expires_on,"2027-11-30");
 assert.ok(call.args.p_idempotency_key.length>=8);
 const dimensions=await page.evaluate(()=>({width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth}));
 assert.equal(dimensions.width,393);assert.equal(dimensions.scrollWidth,393);
 await page.close();
});


test("Android-sized Buyer Engine drafts are fetched server-side and require owner approval before copy",async()=>{
 const page=await signedInPage('window.__buyerDraftResponse={success:true,safe_to_send:false,requires_owner_approval:true,drafts:[{requestRef:"request-ci-1",buyerName:"Asha",buyerPhone:"919876543210",category:"Grocery",locality:"Pimpri, Pune",requirement:"I need 20 kg rice delivered this week.",message:"Hello Asha, this is CI Shop responding to your UrbanLeads enquiry. Please confirm your preferred delivery slot.",status:"awaiting_owner_approval",safeToSend:false}]};');
 await page.context().grantPermissions(["clipboard-read","clipboard-write"]);
 await page.locator("#refreshBuyerDrafts").click();
 await page.waitForFunction(()=>document.querySelector("#buyerDraftResults").textContent.includes("Asha"));
 const call=await page.evaluate(()=>window.__functionCalls[0]);
 assert.equal(call.name,"duk-whatsapp-order-drafts");
 assert.equal(call.options.body.business_id,"22222222-2222-4222-8222-222222222222");
 assert.equal(await page.evaluate(()=>window.__tableReads.includes("urbanleads_buyer_requests")),false);
 assert.equal(await page.evaluate(()=>window.__tableReads.includes("urbanleads_buyer_request_matches")),false);
 const approve=page.getByRole("button",{name:"Approve draft & copy message"});
 assert.equal(await approve.isEnabled(),false);
 await page.getByLabel(/I reviewed the buyer's request/).check();
 assert.equal(await approve.isEnabled(),true);
 await approve.click();
 await page.waitForFunction(()=>document.querySelector("#buyerDraftStatus").textContent.includes("No WhatsApp message was sent"));
 const copied=await page.evaluate(()=>navigator.clipboard.readText());
 assert.match(copied,/Hello Asha/);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 assert.equal(await page.evaluate(()=>window.__functionCalls.length),1);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Buyer WhatsApp draft UI fails closed when the server function rejects access",async()=>{
 const page=await signedInPage('window.__buyerDraftResponse={success:false,error:"Shop not found for this account."};');
 await page.locator("#refreshBuyerDrafts").click();
 await page.waitForFunction(()=>document.querySelector("#buyerDraftStatus").textContent.includes("Shop not found"));
 assert.equal(await page.locator("#buyerDraftResults").innerText(),"No buyer requests loaded.");
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 await page.close();
});

test("Android-sized Shop Digital Twin is read-only, tenant-filtered and renders the live inventory snapshot",async()=>{
 const page=await signedInPage();
 await page.locator("#shopTwin").scrollIntoViewIfNeeded();
 await page.waitForFunction(()=>document.querySelector("#shopTwinStatus").textContent.includes("Complete read-only snapshot refreshed"));
 const content=await page.locator("#shopTwinResults").innerText();
 assert.match(content,/Active products/);
 assert.match(content,/Rice/);
 assert.match(content,/Main Shop/);
 assert.match(content,/purchase/);
 assert.match(content,/Reorder watch/);
 const twinQueries=await page.evaluate(()=>window.__tableQueries.filter(x=>["duk_stock_balances","duk_stock_movements"].includes(x.table)));
 assert.equal(twinQueries.length,2);
 for(const query of twinQueries)assert.ok(query.filters.some(x=>x.column==="business_id"&&x.value==="22222222-2222-4222-8222-222222222222"));
 const balanceQuery=twinQueries.find(x=>x.table==="duk_stock_balances");
 assert.deepEqual(balanceQuery.range,[0,499],"inventory balances must be fetched in deterministic pages");
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 await page.locator("#refreshShopTwin").click();
 await page.waitForFunction(()=>document.querySelector("#shopTwinStatus").textContent.includes("Complete read-only snapshot refreshed"));
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 const dimensions=await page.evaluate(()=>({width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth}));
 assert.equal(dimensions.width,393);assert.equal(dimensions.scrollWidth,393);
 await page.close();
});


test("Shop Digital Twin paginates beyond 500 tenant-scoped balances without truncating totals",async()=>{
 const page=await signedInPage("window.__largeBalanceCount=501");
 await page.waitForFunction(()=>document.querySelector("#shopTwinStatus").textContent.includes("Complete read-only snapshot refreshed"));
 const ranges=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_stock_balances").map(x=>x.range));
 assert.deepEqual(ranges,[[0,499],[500,999]]);
 assert.match(await page.locator("#shopTwinStatus").innerText(),/501 stocked product\/location lines/);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 await page.close();
});

test("Shop Digital Twin fails closed when tenant-scoped stock data cannot be read",async()=>{
 const page=await signedInPage();
 await page.evaluate(()=>{window.__tableErrors={duk_stock_balances:"permission denied"};});
 await page.locator("#refreshShopTwin").click();
 await page.waitForFunction(()=>document.querySelector("#shopTwinStatus").textContent.includes("permission denied"));
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 await page.close();
});


test("Android-sized shop onboarding creates a location only after owner approval",async()=>{
 const page=await signedInPage();
 assert.equal(await page.locator("#createLocation").isEnabled(),false);
 await page.locator("#newLocationName").fill("Secondary Warehouse");
 await page.locator("#newLocationType").selectOption("warehouse");
 await page.locator("#locationOwnerConfirm").check();
 assert.equal(await page.locator("#createLocation").isEnabled(),true);
 await page.locator("#createLocation").click();
 await page.waitForFunction(()=>window.__tableWrites.some(x=>x.table==="duk_inventory_locations"));
 const write=await page.evaluate(()=>window.__tableWrites.find(x=>x.table==="duk_inventory_locations"));
 assert.equal(write.rows.business_id,"22222222-2222-4222-8222-222222222222");
 assert.equal(write.rows.name,"Secondary Warehouse");
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized CSV import previews duplicates and requires owner approval before one tenant-scoped insert",async()=>{
 const page=await signedInPage();
 const csv="name,base_unit,sku,selling_price,cost_price,reorder_level\nPremium Rice,kg,PR-1,55,40,5\nRice,kg,R-1,50,35,4\nDuplicate Premium,kg,pr-1,60,45,6";
 await page.locator("#catalogueCsv").setInputFiles({name:"catalogue.csv",mimeType:"text/csv",buffer:Buffer.from(csv)});
 await page.locator("#previewCatalogue").click();
 await page.waitForFunction(()=>document.querySelector("#cataloguePreview").textContent.includes("Valid new products"));
 const preview=await page.locator("#cataloguePreview").innerText();
 assert.match(preview,/Valid new products: 1/);
 assert.match(preview,/Duplicates skipped: 2/);
 assert.equal(await page.locator("#importCatalogue").isEnabled(),false);
 assert.equal(await page.evaluate(()=>window.__tableWrites.length),0);
 await page.locator("#catalogueOwnerConfirm").check();
 await page.locator("#importCatalogue").click();
 await page.waitForFunction(()=>window.__tableWrites.some(x=>x.table==="duk_products"));
 const write=await page.evaluate(()=>window.__tableWrites.find(x=>x.table==="duk_products"));
 assert.equal(write.rows.length,1);
 assert.equal(write.rows[0].business_id,"22222222-2222-4222-8222-222222222222");
 assert.equal(write.rows[0].sku,"PR-1");
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized multi-location transfer stays unposted until the final atomic-post button is pressed",async()=>{
 const page=await signedInPage();
 await page.locator("#transferProduct").selectOption("p-en");
 await page.locator("#transferFrom").selectOption("loc-1");
 await page.locator("#transferTo").selectOption("loc-2");
 await page.locator("#transferQuantity").fill("2");
 await page.locator("#prepareTransfer").click();
 await page.waitForFunction(()=>document.querySelector("#transferPreview").textContent.includes("From:"));
 assert.match(await page.locator("#transferPreview").innerText(),/Main Shop.*available 3/s);
 assert.match(await page.locator("#transferPreview").innerText(),/Warehouse/);
 await page.locator("#transferOwnerReview").check();
 assert.match(await page.locator("#transferStatus").innerText(),/Owner approval recorded.*Press Approve & transfer stock to post the atomic transfer/i);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 assert.equal(await page.evaluate(()=>window.__tableWrites.length),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("concurrent duplicate-SKU import rejection is surfaced without overwriting existing catalogue rows",async()=>{
 const page=await signedInPage();
 await page.addInitScript(()=>{});
 await page.locator("#catalogueCsv").setInputFiles({name:"one.csv",mimeType:"text/csv",buffer:Buffer.from("name,base_unit,sku\nNew Product,kg,NEW-1")});
 await page.locator("#previewCatalogue").click();
 await page.locator("#catalogueOwnerConfirm").check();
 await page.evaluate(()=>window.__insertErrors={duk_products:"duplicate key value violates unique constraint"});
 await page.locator("#importCatalogue").click();
 await page.waitForFunction(()=>document.querySelector("#catalogueStatus").textContent.includes("Import failed"));
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 await page.close();
});


test("Android-sized multi-location transfer requires owner review and posts one atomic RPC",async()=>{
 const page=await signedInPage();
 await page.locator("#transferProduct").selectOption("p-en");
 await page.locator("#transferFrom").selectOption("loc-1");
 await page.locator("#transferTo").selectOption("loc-2");
 await page.locator("#transferQuantity").fill("2");
 await page.locator("#prepareTransfer").click();
 await page.waitForFunction(()=>document.querySelector("#transferPreview").textContent.includes("awaiting owner approval"));
 assert.equal(await page.locator("#postTransfer").isDisabled(),true);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.some(x=>x.name==="duk_post_stock_transfer")),false);
 await page.locator("#transferOwnerReview").check();
 assert.equal(await page.locator("#postTransfer").isDisabled(),false);
 await page.locator("#postTransfer").click();
 await page.waitForFunction(()=>window.__rpcCalls.some(x=>x.name==="duk_post_stock_transfer"));
 const call=await page.evaluate(()=>window.__rpcCalls.find(x=>x.name==="duk_post_stock_transfer"));
 assert.equal(call.args.p_business_id,"22222222-2222-4222-8222-222222222222");
 assert.equal(call.args.p_source_location_id,"loc-1");
 assert.equal(call.args.p_destination_location_id,"loc-2");
 assert.equal(call.args.p_lines[0].product_id,"p-en");
 assert.equal(call.args.p_lines[0].quantity,2);
 assert.equal(call.args.p_owner_confirmed,true);
 assert.equal(typeof call.args.p_idempotency_key,"string");
 assert.ok(call.args.p_idempotency_key.length>=8);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),true);
 await page.close();
});

test("Android-sized FEFO lot traceability displays sale allocations with tenant-scoped reads",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#intelligenceResults").textContent.includes("Recent FEFO lot allocations"));
 const text=await page.locator("#intelligenceResults").innerText();
 assert.match(text,/BATCH-15-A/);
 assert.match(text,/sale-ci-15/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_expiry_lot_allocations"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_expiry_lot_allocations")),false);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized customer sales return audit is tenant-scoped and read-only",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#salesReturnAuditResults").textContent.includes("Customer returned damaged item"));
 const text=await page.locator("#salesReturnAuditResults").innerText();
 assert.match(text,/Customer returned damaged item/);
 assert.match(text,/sale-ci-/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_sales_return_events"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_sales_return_events")),false);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized supplier purchase return audit is tenant-scoped and read-only",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#purchaseReturnAuditResults").textContent.includes("Supplier sent damaged material"));
 const text=await page.locator("#purchaseReturnAuditResults").innerText();
 assert.match(text,/Supplier return purchase/);
 assert.match(text,/Purchase purchase/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_purchase_return_events"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_purchase_return_events")),false);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized stock transfer audit history is tenant-scoped and read-only",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#intelligenceResults").textContent.includes("Recent stock transfers"));
 const text=await page.locator("#intelligenceResults").innerText();
 assert.match(text,/Transfer transfer · loc-sour/);
 assert.match(text,/loc-sour/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_stock_transfer_events"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_stock_transfer_events")),false);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});


test("Android-sized stock adjustment audit history is tenant-scoped, immutable and read-only",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#intelligenceResults").textContent.includes("Recent stock adjustments"));
 const text=await page.locator("#intelligenceResults").innerText();
 assert.match(text,/Adjustment adjustme · Damaged during handling/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_stock_adjustment_events"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_stock_adjustment_events")),false);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});


test("Android-sized low-stock alert acknowledgement is owner-scoped, idempotent and read-only in the browser",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#intelligenceResults").textContent.includes("Acknowledge alert"));
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_low_stock_acknowledgements"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 await page.getByRole("button",{name:"Acknowledge alert"}).click();
 await page.waitForFunction(()=>window.__rpcCalls.some(x=>x.name==="duk_acknowledge_low_stock_alert"));
 const call=await page.evaluate(()=>window.__rpcCalls.find(x=>x.name==="duk_acknowledge_low_stock_alert"));
 assert.deepEqual(call.args,{p_business_id:"22222222-2222-4222-8222-222222222222",p_product_id:"p-en",p_location_id:"loc-1",p_note:""});
 await page.waitForFunction(()=>document.querySelector("#intelligenceResults").textContent.includes("Acknowledged for this stock snapshot."));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_low_stock_acknowledgements")),false);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});


test("Android-sized customer sale audit history is tenant-scoped, immutable and read-only",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#intelligenceResults").textContent.includes("Recent customer sales"));
 const text=await page.locator("#intelligenceResults").innerText();
 assert.match(text,/Sale sale-ci-/);
 assert.match(text,/1 × 125\.00 = 125\.00/);
 assert.match(text,/invoice INV-CI-25 · date 2026-12-25 · total ₹125\.00/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_sale_events"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_sale_events")),false);
 const itemReads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_sale_event_items"));
 assert.ok(itemReads.length>0);
 assert.ok(itemReads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_sale_event_items")),false);
 const headerReads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_sale_event_headers"));
 assert.ok(headerReads.length>0);
 assert.ok(headerReads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_sale_event_headers")),false);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized customer sale payment ledger is tenant-scoped, read-only in history and owner-confirmed for writes",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#paymentResults").textContent.includes("UPI-CI-26"));
 assert.match(await page.locator("#paymentResults").innerText(),/₹25\.00 · upi · UPI-CI-26/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_sale_payment_events"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_sale_payment_events")),false);
 await page.locator("#paymentSale").selectOption("sale-ci-23");
 await page.locator("#paymentAmount").fill("25");
 await page.locator("#paymentMethod").selectOption("upi");
 await page.locator("#paymentReference").fill("UPI-NEW-CI-26");
 assert.equal(await page.locator("#recordSalePayment").isDisabled(),true);
 await page.locator("#paymentOwnerConfirm").check();
 assert.equal(await page.locator("#recordSalePayment").isDisabled(),false);
 await page.locator("#recordSalePayment").click();
 await page.waitForFunction(()=>window.__rpcCalls.some(x=>x.name==="duk_record_sale_payment"));
 const call=await page.evaluate(()=>window.__rpcCalls.find(x=>x.name==="duk_record_sale_payment"));
 assert.deepEqual(call.args,{p_business_id:"22222222-2222-4222-8222-222222222222",p_sale_id:"sale-ci-23",p_amount:25,p_payment_method:"upi",p_idempotency_key:call.args.p_idempotency_key,p_reference:"UPI-NEW-CI-26",p_owner_confirmed:true});
 assert.ok(call.args.p_idempotency_key.length>=8);
 assert.match(await page.locator("#paymentStatus").innerText(),/Payment recorded/);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized customer payment refund ledger is tenant-scoped, immutable in history and owner-confirmed",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#refundResults").textContent.includes("REFUND-CI-27"));
 assert.match(await page.locator("#refundResults").innerText(),/Refund ₹5\.00 · Customer returned one item · REFUND-CI-27/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_sale_payment_refund_events"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_sale_payment_refund_events")),false);
 await page.locator("#refundPayment").selectOption("payment-ci-26");
 await page.locator("#refundAmount").fill("5");
 await page.locator("#refundReason").fill("Customer returned item");
 await page.locator("#refundReference").fill("REFUND-NEW-CI-27");
 assert.equal(await page.locator("#recordSaleRefund").isDisabled(),true);
 await page.locator("#refundOwnerConfirm").check();
 assert.equal(await page.locator("#recordSaleRefund").isDisabled(),false);
 await page.locator("#recordSaleRefund").click();
 await page.waitForFunction(()=>window.__rpcCalls.some(x=>x.name==="duk_record_sale_payment_refund"));
 const call=await page.evaluate(()=>window.__rpcCalls.find(x=>x.name==="duk_record_sale_payment_refund"));
 assert.deepEqual({...call.args,p_idempotency_key:"stable-test-key"},{p_business_id:"22222222-2222-4222-8222-222222222222",p_payment_id:"payment-ci-26",p_amount:5,p_reason:"Customer returned item",p_idempotency_key:"stable-test-key",p_reference:"REFUND-NEW-CI-27",p_owner_confirmed:true});
 assert.ok(call.args.p_idempotency_key.length>=8);
 assert.match(await page.locator("#refundStatus").innerText(),/Refund recorded/);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized customer sale reconciliation uses the complete owner-scoped summary and performs no writes",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#saleReconciliationResults").textContent.includes("Outstanding balance"));
 const text=await page.locator("#saleReconciliationResults").innerText();
 assert.match(text,/Posted sales: 1/);
 assert.match(text,/Sale amount: ₹125\.00/);
 assert.match(text,/Payments received: ₹25\.00/);
 assert.match(text,/Refunds total: ₹5\.00/);
 assert.match(text,/Net amount received: ₹20\.00/);
 assert.match(text,/Outstanding balance: ₹105\.00/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_sale_reconciliation_summary"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_sale_reconciliation_summary")),false);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized per-sale statement displays payment and refund balances from owner-scoped view",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#saleStatementResults").textContent.includes("Outstanding:"));
 const text=await page.locator("#saleStatementResults").innerText();
 assert.match(text,/INV-CI-23/);
 assert.match(text,/Sale amount: ₹125\.00/);
 assert.match(text,/Payments: ₹25\.00/);
 assert.match(text,/Refunds: ₹5\.00/);
 assert.match(text,/Net received: ₹20\.00/);
 assert.match(text,/Outstanding: ₹105\.00/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_sale_reconciliation_by_sale"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_sale_reconciliation_by_sale")),false);
 await page.close();
});

test("Android-sized customer account flow requires explicit identity confirmation and keeps reads tenant-scoped",async()=>{
 const page=await signedInPage('window.__customers=[{id:"customer-ci-30",display_name:"Existing Customer",phone:"+919999000001",email:""}];');
 await page.waitForFunction(()=>document.querySelector("#customerStatus").textContent.includes("active customers"));
 assert.equal(await page.locator("#createCustomer").isVisible(),true);
 await page.locator("#customerName").fill("Verified Customer");
 await page.locator("#customerPhone").fill("+919999000001");
 assert.equal(await page.locator("#createCustomer").isDisabled(),true);
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_customers")),false);
 await page.locator("#customerCreateConfirm").check();
 assert.equal(await page.locator("#createCustomer").isDisabled(),false);
 await page.evaluate(()=>{window.__signedIn=false;});
 await page.locator("#createCustomer").click();
 await page.waitForFunction(()=>document.querySelector("#customerStatus").textContent.includes("Sign-in changed"));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_customers")),false);
 await page.evaluate(()=>{window.__signedIn=true;});
 await page.locator("#createCustomer").click();
 await page.waitForFunction(()=>window.__tableWrites.some(x=>x.table==="duk_customers"));
 assert.equal(await page.locator("#customerCreateConfirm").isChecked(),false);
 const created=await page.evaluate(()=>window.__tableWrites.find(x=>x.table==="duk_customers"));
 assert.equal(created.rows.business_id,"22222222-2222-4222-8222-222222222222");
 assert.equal(created.rows.created_by,"11111111-1111-4111-8111-111111111111");
 await page.locator("#customerSale").selectOption("sale-ci-23");
 await page.locator("#saleCustomer").selectOption("customer-ci-30");
 assert.equal(await page.locator("#assignSaleCustomer").isEnabled(),false);
 await page.waitForFunction(()=>document.querySelector("#customerActivityResults").textContent.includes("Payment received"));
 const activity=await page.locator("#customerActivityResults").innerText();
 assert.match(activity,/Invoice/);
 assert.match(activity,/Payment received/);
 await page.locator("#activityCustomerFilter").selectOption("customer-ci-30");
 await page.locator("#activityTypeFilter").selectOption("payment_received");
 assert.equal(await page.locator("#customerActivityResults p").count(),1);
 assert.match(await page.locator("#customerActivityResults").innerText(),/Payment received/);
 await page.locator("#activityFromDate").fill("2026-12-25");
 await page.locator("#activityToDate").fill("2026-12-25");
 assert.match(await page.locator("#customerActivityFilterStatus").innerText(),/1 of 2 activity events shown/);
 const downloadPromise=page.waitForEvent("download");
 await page.locator("#exportCustomerActivity").click();
 const activityDownload=await downloadPromise;
 assert.ok(activityDownload.suggestedFilename().endsWith(".csv"));
 await page.locator("#clearActivityFilters").click();
 assert.equal(await page.locator("#activityTypeFilter").inputValue(),"");
 await page.locator("#customerAssignConfirm").check();
 await page.locator("#assignSaleCustomer").click();
 await page.waitForFunction(()=>window.__rpcCalls.some(x=>x.name==="duk_assign_sale_customer"));
 const call=await page.evaluate(()=>window.__rpcCalls.find(x=>x.name==="duk_assign_sale_customer"));
 assert.equal(call.args.p_business_id,"22222222-2222-4222-8222-222222222222");
 assert.equal(call.args.p_sale_id,"sale-ci-23");
 assert.equal(call.args.p_customer_id,"customer-ci-30");
 assert.equal(call.args.p_owner_confirmed,true);
 await page.waitForFunction(()=>window.__tableQueries.some(x=>x.table==="duk_customer_receivables_aging"));
 const agingReads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_customer_receivables_aging"));
 assert.ok(agingReads.length>0);
 assert.ok(agingReads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.locator("#customerReceivablesAging").isVisible(),true);
 await page.waitForFunction(()=>window.__tableQueries.some(x=>x.table==="duk_customer_collection_worklist"));
 const collectionReads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_customer_collection_worklist"));
 assert.ok(collectionReads.length>0);
 assert.ok(collectionReads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.match(await page.locator("#customerCollectionWorklist").innerText(),/CI Customer · INV-CI-23/);
 assert.match(await page.locator("#customerCollectionWorklist").innerText(),/42 days \(31-60\)/);
 await page.locator("#collectionAgingFilter").selectOption("31-60");
 assert.match(await page.locator("#collectionWorklistStatus").innerText(),/1 open invoices shown/);
 await page.locator("#collectionAgingFilter").selectOption("90+");
 assert.equal(await page.locator("#customerCollectionWorklist").innerText(),"No open invoices match this aging bucket.");
 await page.locator("#collectionAgingFilter").selectOption("31-60");
 const promiseCard=page.locator("#customerCollectionWorklist .field").first();
 await promiseCard.getByLabel("Promised amount").fill("50");
 await promiseCard.getByLabel("Follow-up note").fill("Customer agreed to pay next week");
 await promiseCard.getByLabel("I confirm this collection promise was agreed with the customer.").check();
 await promiseCard.getByRole("button",{name:"Record promise"}).click();
 await page.waitForFunction(()=>window.__rpcCalls.some(x=>x.name==="duk_record_customer_collection_followup"));
 const followupCall=await page.evaluate(()=>window.__rpcCalls.find(x=>x.name==="duk_record_customer_collection_followup"));
 assert.equal(followupCall.args.p_business_id,"22222222-2222-4222-8222-222222222222");
 assert.equal(followupCall.args.p_sale_id,"sale-ci-23");
 assert.equal(followupCall.args.p_promised_amount,50);
 assert.equal(followupCall.args.p_owner_confirmed,true);
 assert.ok(followupCall.args.p_idempotency_key.length>=8);
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>["duk_customer_collection_worklist","duk_customer_collection_followups"].includes(x.table))),false);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>["duk_customers","duk_sales","duk_customer_account_statement","duk_customer_account_activity"].includes(x.table)));
 assert.ok(reads.length>=4);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized collection promise tracker is tenant-scoped, status-filterable and read-only",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#collectionPromiseTracker").textContent.includes("Customer agreed to pay next week"));
 await page.waitForFunction(()=>document.querySelector("#collectionPromisePortfolio").textContent.includes("Upcoming: 1 · ₹50.00"));
 await page.waitForFunction(()=>document.querySelector("#collectionPromiseForecast").textContent.includes("Expected collection: ₹30.00"));
 await page.waitForFunction(()=>document.querySelector("#collectionPromiseExposure").textContent.includes("Outstanding ₹105.00"));
 const text=await page.locator("#collectionPromiseTracker").innerText();
 assert.match(text,/CI Customer · INV-CI-23/);
 assert.match(text,/UPCOMING · Promise: 2026-12-26 · ₹50\.00 · Current outstanding: ₹105\.00/);
 const forecastReads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_customer_collection_promise_forecast"));
 assert.ok(forecastReads.length>0);
 assert.ok(forecastReads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.match(await page.locator("#collectionPromiseForecast").innerText(),/2026-12-26 · UPCOMING/);
 const portfolioReads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_customer_collection_promise_portfolio"));
 assert.ok(portfolioReads.length>0);
 assert.ok(portfolioReads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.match(await page.locator("#collectionPromisePortfolio").innerText(),/Overdue: 0 · ₹0.00/);
 const exposureReads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_customer_collection_promise_exposure"));
 assert.ok(exposureReads.length>0);
 assert.ok(exposureReads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.match(await page.locator("#collectionPromiseExposure").innerText(),/CI Customer/);
 assert.match(await page.locator("#collectionPromiseExposure").innerText(),/0 overdue/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_customer_collection_followup_status"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_customer_collection_followup_status")),false);
 await page.locator("#promiseStatusFilter").selectOption("overdue");
 assert.equal(await page.locator("#collectionPromiseTracker").innerText(),"No collection promises match this status.");
 await page.locator("#promiseStatusFilter").selectOption("upcoming");
 assert.match(await page.locator("#collectionPromiseTracker").innerText(),/UPCOMING/);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});


test("Android-sized customer collection priority is tenant-scoped, filterable and read-only",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#collectionPriorityResults").textContent.includes("CI Customer · MEDIUM"));
 const text=await page.locator("#collectionPriorityResults").innerText();
 assert.match(text,/1 open invoices · Outstanding ₹105\.00 · Oldest invoice 42 days/);
 assert.match(text,/0 overdue promises · ₹0\.00 overdue promise exposure/);
 assert.match(text,/Suggested next step \(manual\): Share the account statement for customer review/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_customer_collection_priority"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_customer_collection_priority")),false);
 await page.locator("#collectionPriorityFilter").selectOption("critical");
 assert.equal(await page.locator("#collectionPriorityResults").innerText(),"No customers match this priority band.");
 await page.locator("#collectionPriorityFilter").selectOption("medium");
 assert.match(await page.locator("#collectionPriorityResults").innerText(),/CI Customer · MEDIUM/);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});


test("Android-sized collection priority portfolio summary is tenant-scoped and read-only",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#collectionPrioritySummary").textContent.includes("MEDIUM · 1 customers"));
 const text=await page.locator("#collectionPrioritySummary").innerText();
 assert.match(text,/1 open invoices · Outstanding ₹105\.00/);
 assert.match(text,/0 overdue promises · ₹0\.00 overdue exposure · Oldest invoice 42 days/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_customer_collection_priority_summary"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_customer_collection_priority_summary")),false);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});


test("Android-sized promise lateness breakdown is tenant-scoped and read-only",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#promiseLatenessResults").textContent.includes("UPCOMING"));
 const text=await page.locator("#promiseLatenessResults").innerText();
 assert.match(text,/1 promise\(s\) · 1 customer\(s\) · Promise exposure ₹50\.00 · Current outstanding ₹105\.00/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_customer_collection_promise_lateness"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_customer_collection_promise_lateness")),false);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});


test("Android-sized overdue promise recovery queue is tenant-scoped, balance-capped and read-only",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#promiseRecoveryResults").textContent.includes("CI Customer"));
 const text=await page.locator("#promiseRecoveryResults").innerText();
 assert.match(text,/OVERDUE 1 7 DAYS · 5 days overdue · Promise ₹50\.00 · Recoverable exposure ₹50\.00 · Outstanding ₹105\.00/);
 assert.match(text,/Suggested next step \(manual\): Check whether the customer needs the invoice statement or payment details/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_customer_collection_promise_recovery_queue"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_customer_collection_promise_recovery_queue")),false);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});


test("Android-sized recovery portfolio summary reconciles and stays tenant-scoped",async()=>{
 const page=await signedInPage();
 await page.waitForFunction(()=>document.querySelector("#promiseRecoverySummaryResults").textContent.includes("1 overdue promises"));
 const text=await page.locator("#promiseRecoverySummaryResults").innerText();
 assert.match(text,/1 overdue promises · 1 customers · Recoverable exposure ₹50\.00/);
 assert.match(text,/Maximum lateness 5 days · Oldest promised date 2026-12-20/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_customer_collection_promise_recovery_summary"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_customer_collection_promise_recovery_summary")),false);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 await page.close();
});


test("rejected expiry RPC preserves entered values, reports failure, restores button and allows a deliberate retry",async()=>{
 const page=await signedInPage('window.__rpcReject={duk_register_expiry_lot:"simulated connection reset"};');
 await page.waitForFunction(()=>document.querySelector("#expiryProduct").options.length>0&&document.querySelector("#expiryLocation").options.length>0);
 await page.locator("#expiryProduct").selectOption("p-en");
 await page.locator("#expiryLocation").selectOption("loc-1");
 await page.locator("#expiryLotCode").fill("RUNTIME-LOT-RETRY");
 await page.locator("#expiryQuantity").fill("17");
 await page.locator("#expiryDate").fill("2027-10-31");
 const save=page.locator("#saveExpiryLot");
 await save.click();
 await page.waitForFunction(()=>document.querySelector("#intelligenceStatus").textContent.includes("simulated connection reset"));
 assert.equal(await page.locator("#expiryLotCode").inputValue(),"RUNTIME-LOT-RETRY");
 assert.equal(await page.locator("#expiryQuantity").inputValue(),"17");
 assert.equal(await page.locator("#expiryDate").inputValue(),"2027-10-31");
 assert.equal(await save.isEnabled(),true);
 assert.match(await page.locator("#intelligenceStatus").innerText(),/Form values were retained/);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.filter(x=>x.name==="duk_register_expiry_lot").length),1);
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_expiry_lots")),false);
 await page.evaluate(()=>{delete window.__rpcReject.duk_register_expiry_lot;});
 await save.click();
 await page.waitForFunction(()=>document.querySelector("#intelligenceStatus").textContent.includes("Expiry lot saved"));
 assert.equal(await page.locator("#expiryLotCode").inputValue(),"");
 assert.equal(await page.locator("#expiryQuantity").inputValue(),"");
 assert.equal(await page.locator("#expiryDate").inputValue(),"");
 assert.equal(await page.evaluate(()=>window.__rpcCalls.filter(x=>x.name==="duk_register_expiry_lot").length),2);
 await page.close();
});

test("rejected PO transition reconciles a server-committed approval from refreshed authoritative state",async()=>{
 const page=await signedInPage('window.__purchaseOrderStatus="draft";window.__rpcReject={duk_transition_purchase_order:"simulated response lost"};window.__rpcCommitThenReject={duk_transition_purchase_order:"approved"};');
 page.on("dialog",dialog=>dialog.accept());
 await page.waitForFunction(()=>document.querySelector("#purchaseOrderResults").textContent.includes("· draft ·"));
 const approve=page.getByRole("button",{name:"Approve purchase order"});
 assert.equal(await approve.count(),1);
 await approve.click();
 await page.waitForFunction(()=>document.querySelector("#procurementStatus").textContent.includes("simulated response lost"));
 await page.waitForFunction(()=>document.querySelector("#purchaseOrderResults").textContent.includes("· approved ·"));
 assert.equal(await page.getByRole("button",{name:"Approve purchase order"}).count(),0);
 assert.equal(await page.getByRole("button",{name:"Mark purchase order sent"}).count(),1);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.filter(x=>x.name==="duk_transition_purchase_order").length),1);
 assert.match(await page.locator("#procurementStatus").innerText(),/PO transition request failed/);
 await page.close();
});


test("Android-sized barcode camera scans one code, stops tracks and never posts stock",async()=>{
 const page=await signedInPage(`
  window.__cameraStopped=false;window.__cameraStarted=0;
  navigator.mediaDevices.getUserMedia=async()=>{window.__cameraStarted++;return {getTracks:()=>[{stop:()=>{window.__cameraStopped=true;}}]};};
  let streamValue=null;Object.defineProperty(HTMLMediaElement.prototype,"srcObject",{configurable:true,get(){return streamValue;},set(value){streamValue=value;}});
  HTMLMediaElement.prototype.play=async function(){return undefined;};
  Object.defineProperty(HTMLVideoElement.prototype,"readyState",{configurable:true,get(){return 2;}});
  window.BarcodeDetector=class{static getSupportedFormats(){return ["ean_13","ean_8","code_128"];}constructor(options){window.__barcodeFormats=options.formats;}async detect(){return [{rawValue:"8901234567890"}];}};
 `);
 await page.locator("#startBarcode").click();
 await page.waitForFunction(()=>document.querySelector("#manualBarcode").value==="8901234567890");
 assert.match(await page.locator("#barcodeStatus").innerText(),/Verify the code and tap Find product/);
 assert.equal(await page.evaluate(()=>window.__cameraStarted),1);
 assert.equal(await page.evaluate(()=>window.__cameraStopped),true);
 assert.deepEqual(await page.evaluate(()=>window.__barcodeFormats),["ean_13","ean_8","code_128"]);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 assert.equal(await page.evaluate(()=>window.__tableWrites.length),0);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized manual barcode fallback matches one active shop product without changing stock",async()=>{
 const page=await signedInPage();
 await page.locator("#manualBarcode").fill("8901234567890");
 await page.locator("#lookupBarcode").click();
 await page.waitForFunction(()=>document.querySelector("#barcodeStatus").textContent.includes("Catalogue match: Rice"));
 assert.match(await page.locator("#barcodeStatus").innerText(),/Owner review required/);
 assert.match(await page.locator("#barcodeStatus").innerText(),/does not change stock/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_product_barcodes"));
 const lookupReads=reads.filter(x=>x.filters.some(f=>f.column==="barcode_normalized"));
 assert.ok(lookupReads.length>0);
 assert.ok(lookupReads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.ok(lookupReads.every(x=>x.filters.some(f=>f.column==="barcode_normalized"&&f.value==="8901234567890")));
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 assert.equal(await page.evaluate(()=>window.__tableWrites.length),0);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});


test("Android camera stream stops when the document becomes hidden",async()=>{
 const page=await signedInPage(`
  window.__cameraStopped=false;
  navigator.mediaDevices.getUserMedia=async()=>({getTracks:()=>[{stop:()=>{window.__cameraStopped=true;}}]});
  let streamValue=null;Object.defineProperty(HTMLMediaElement.prototype,"srcObject",{configurable:true,get(){return streamValue;},set(value){streamValue=value;}});
  HTMLMediaElement.prototype.play=async function(){return undefined;};
  Object.defineProperty(HTMLVideoElement.prototype,"readyState",{configurable:true,get(){return 2;}});
  window.BarcodeDetector=class{static getSupportedFormats(){return ["ean_13"];}constructor(){}async detect(){return [];}};
 `);
 await page.locator("#startBarcode").click();
 await page.waitForFunction(()=>window.__cameraStopped===false&&document.querySelector("#barcodeStatus").textContent.includes("Camera active"));
 await page.evaluate(()=>{Object.defineProperty(document,"visibilityState",{configurable:true,value:"hidden"});document.dispatchEvent(new Event("visibilitychange"));});
 await page.waitForFunction(()=>window.__cameraStopped===true);
 assert.equal(await page.evaluate(()=>document.querySelector("#barcodeVideo").srcObject),null);
 assert.equal(await page.evaluate(()=>window.__tableWrites.length),0);
 await page.close();
});

test("Android speech recognition stops on pagehide",async()=>{
 const page=await signedInPage(`
  window.__speechInstances=[];
  window.SpeechRecognition=class{constructor(){this.stopCount=0;window.__speechInstances.push(this);}start(){this.started=true;}stop(){this.stopCount++;}};
 `);
 await page.locator("#listen").click();
 assert.equal(await page.evaluate(()=>window.__speechInstances.length),1);
 await page.evaluate(()=>window.dispatchEvent(new Event("pagehide")));
 assert.equal(await page.evaluate(()=>window.__speechInstances[0].stopCount),1);
 await page.close();
});

test("Android speech recognition stops immediately on Supabase auth sign-out",async()=>{
 const page=await signedInPage(`
  window.__speechInstances=[];
  window.SpeechRecognition=class{constructor(){this.stopCount=0;window.__speechInstances.push(this);}start(){this.started=true;}stop(){this.stopCount++;}};
 `);
 await page.locator("#listen").click();
 await page.evaluate(()=>window.__authCallback("SIGNED_OUT",{}));
 assert.equal(await page.evaluate(()=>window.__speechInstances[0].stopCount),1);
 await page.close();
});

test("camera and microphone Permissions-Policy is denied globally and allowed only on AI Dukaan workspace",async()=>{
 const vercel=JSON.parse(await readFile(resolve(root,"vercel.json"),"utf8"));
 const global=vercel.headers.find(x=>x.source==="/(.*)").headers.find(x=>x.key==="Permissions-Policy").value;
 const route=vercel.headers.find(x=>x.source==="/ai-dukaan-manager.html").headers.find(x=>x.key==="Permissions-Policy").value;
 assert.match(global,/camera=\(\)/);assert.match(global,/microphone=\(\)/);
 assert.match(route,/camera=\(self\)/);assert.match(route,/microphone=\(self\)/);
 const staticHeaders=await readFile(resolve(root,"dist/_headers"),"utf8");
 assert.match(staticHeaders,/Permissions-Policy: camera=\(\), microphone=\(\)/);
 assert.match(staticHeaders,/\/ai-dukaan-manager\.html\n  Permissions-Policy: camera=\(self\), microphone=\(self\)/);
});


test("Android-sized camera permission denial keeps manual entry available",async()=>{
 const page=await signedInPage(`
  navigator.mediaDevices.getUserMedia=async()=>{const error=new Error("permission denied");error.name="NotAllowedError";throw error;};
  window.BarcodeDetector=class{static getSupportedFormats(){return ["ean_13"];}constructor(){}};
 `);
 await page.locator("#startBarcode").click();
 await page.waitForFunction(()=>document.querySelector("#barcodeStatus").textContent.includes("Allow camera access"));
 assert.equal(await page.locator("#manualBarcode").isVisible(),true);
 assert.equal(await page.locator("#lookupBarcode").isVisible(),true);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 await page.close();
});


test("Android-sized owner can add a shop-scoped barcode mapping without changing stock",async()=>{
 const page=await signedInPage();
 await page.locator("#barcodeProduct").selectOption("p-en");
 await page.locator("#barcodeMappingValue").fill("8909876543210");
 await page.locator("#barcodeType").selectOption("ean13");
 await page.locator("#saveBarcodeMapping").click();
 await page.waitForFunction(()=>document.querySelector("#barcodeManageStatus").textContent.includes("Barcode mapping added"));
 const write=await page.evaluate(()=>window.__tableWrites.find(x=>x.table==="duk_product_barcodes"&&x.rows));
 assert.equal(write.rows.business_id,"22222222-2222-4222-8222-222222222222");
 assert.equal(write.rows.product_id,"p-en");assert.equal(write.rows.barcode,"8909876543210");
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_stock_transactions"||x.table==="duk_stock_movements")),false);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("barcode catalogue blocks a case-insensitive duplicate before writing",async()=>{
 const page=await signedInPage();
 await page.locator("#barcodeMappingValue").fill(" 8901234567890 ");
 await page.locator("#saveBarcodeMapping").click();
 await page.waitForFunction(()=>document.querySelector("#barcodeManageStatus").textContent.includes("already mapped"));
 assert.equal(await page.evaluate(()=>window.__tableWrites.filter(x=>x.table==="duk_product_barcodes").length),0);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 await page.close();
});

test("owner can edit and remove a barcode mapping with tenant filters and no stock writes",async()=>{
 const page=await signedInPage();
 await page.getByRole("button",{name:"Edit"}).click();
 assert.equal(await page.locator("#barcodeMappingId").inputValue(),"barcode-ci-1");
 await page.locator("#barcodeMappingValue").fill("8900000000001");
 await page.locator("#barcodeType").selectOption("code128");
 await page.locator("#saveBarcodeMapping").click();
 await page.waitForFunction(()=>document.querySelector("#barcodeManageStatus").textContent.includes("updated and audit-recorded"));
 const update=await page.evaluate(()=>window.__tableWrites.find(x=>x.table==="duk_product_barcodes"&&x.update));
 assert.equal(update.update.barcode,"8900000000001");
 assert.ok(update.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222"));
 assert.ok(update.filters.some(f=>f.column==="id"&&f.value==="barcode-ci-1"));
 page.on("dialog",dialog=>dialog.accept());
 await page.getByRole("button",{name:"Remove"}).click();
 await page.waitForFunction(()=>document.querySelector("#barcodeManageStatus").textContent.includes("Barcode mapping removed"));
 const remove=await page.evaluate(()=>window.__tableWrites.find(x=>x.table==="duk_product_barcodes"&&x.delete));
 assert.ok(remove.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222"));
 assert.ok(remove.filters.some(f=>f.column==="id"&&f.value==="barcode-ci-1"));
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 assert.equal(await page.evaluate(()=>window.__tableWrites.some(x=>x.table==="duk_stock_transactions"||x.table==="duk_stock_movements")),false);
 await page.close();
});

test("Android-sized barcode lookup uses normalized exact matching for case-insensitive catalogue codes",async()=>{
 const page=await signedInPage();
 await page.locator("#manualBarcode").fill("abC-1234");
 await page.locator("#lookupBarcode").click();
 await page.waitForFunction(()=>window.__tableQueries.some(x=>x.table==="duk_product_barcodes"&&x.filters.some(f=>f.column==="barcode_normalized"&&f.value==="abc-1234")));
 const lookup=await page.evaluate(()=>window.__tableQueries.find(x=>x.table==="duk_product_barcodes"&&x.filters.some(f=>f.column==="barcode_normalized")));
 assert.ok(lookup.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222"));
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 assert.equal(await page.evaluate(()=>window.__tableWrites.length),0);
 await page.close();
});

test("Android-sized voice UI blocks negated and compound commands before owner confirmation",async()=>{
 const page=await signedInPage();
 await page.locator("#command").fill("do not sell 2 kg rice");
 await page.locator("#parse").click();
 await page.waitForFunction(()=>document.querySelector("#preview").textContent.includes("Need clarification"));
 assert.equal(await page.locator("#post").isVisible(),false);
 assert.match(await page.locator("#preview").innerText(),/negated_command/);
 await page.locator("#command").fill("sell 2 kg rice and purchase 3 kg rice");
 await page.locator("#parse").click();
 await page.waitForFunction(()=>document.querySelector("#preview").textContent.includes("Need clarification"));
 assert.match(await page.locator("#preview").innerText(),/action_choice/);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.length),0);
 assert.equal(await page.evaluate(()=>window.__tableWrites.length),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});


test("Android-sized owner can disposition a returned lot only after explicit confirmation",async()=>{
 const page=await signedInPage("window.__returnFixture=true;");
 await page.waitForFunction(()=>document.querySelector("#returnDispositionList").textContent.includes("B45-LOT-01"));
 assert.equal(await page.locator("#returnDispositionList button").count(),1);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.filter(x=>x.name==="duk_dispose_sales_return_lot").length),0);
 assert.equal(await page.evaluate(()=>window.__tableWrites.length),0);
 await page.locator("#returnDispositionList input[type=number]").fill("1");
 await page.locator("#returnDispositionList textarea").fill("Sealed, dry and inspected");
 await page.locator("#returnDispositionList input[type=checkbox]").check();
 await page.locator("#returnDispositionList button").click();
 await page.waitForFunction(()=>window.__rpcCalls.some(x=>x.name==="duk_dispose_sales_return_lot"));
 const call=await page.evaluate(()=>window.__rpcCalls.find(x=>x.name==="duk_dispose_sales_return_lot"));
 assert.equal(call.args.p_business_id,"22222222-2222-4222-8222-222222222222");
 assert.equal(call.args.p_return_item_id,"return-item-ci-45");
 assert.equal(call.args.p_allocation_id,"allocation-ci-45");
 assert.equal(call.args.p_quantity,1);
 assert.equal(call.args.p_disposition,"restock");
 assert.equal(call.args.p_owner_confirmed,true);
 assert.match(call.args.p_idempotency_key,/^[0-9a-f-]{36}$/i);
 assert.equal(await page.evaluate(()=>window.__tableWrites.length),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized expired return lots cannot offer restock as a disposition",async()=>{
 const page=await signedInPage("window.__returnFixture=true;window.__returnExpired=true;");
 await page.waitForFunction(()=>document.querySelector("#returnDispositionList select"));
 const option=page.locator("#returnDispositionList select option[value=restock]");
 assert.equal(await option.isDisabled(),true);
 await page.locator("#returnDispositionList select").selectOption("quarantine");
 await page.locator("#returnDispositionList textarea").fill("Expired before customer return");
 await page.locator("#returnDispositionList input[type=checkbox]").check();
 await page.locator("#returnDispositionList button").click();
 await page.waitForFunction(()=>window.__rpcCalls.some(x=>x.name==="duk_dispose_sales_return_lot"));
 const call=await page.evaluate(()=>window.__rpcCalls.find(x=>x.name==="duk_dispose_sales_return_lot"));
 assert.equal(call.args.p_disposition,"quarantine");
 assert.equal(call.args.p_owner_confirmed,true);
 assert.equal(await page.evaluate(()=>window.__tableWrites.length),0);
 await page.close();
});


test("Android-sized owner can release inspected quarantined stock as a separate append-only event",async()=>{
 const page=await signedInPage("window.__returnFixture=true;window.__returnQuarantine=true;");
 await page.waitForFunction(()=>document.querySelector("#returnDispositionList").textContent.includes("Quarantine review"));
 assert.equal(await page.locator("#returnDispositionList button").count(),2);
 const resolutionCard=page.locator("#returnDispositionList article").filter({hasText:"Quarantine review"});
 await resolutionCard.locator("select").selectOption("release");
 await resolutionCard.locator("input[type=number]").fill("0.5");
 await resolutionCard.locator("textarea").fill("Seal intact after owner inspection");
 await resolutionCard.locator("input[type=checkbox]").check();
 await resolutionCard.getByRole("button",{name:"Confirm quarantine resolution"}).click();
 await page.waitForFunction(()=>window.__rpcCalls.some(x=>x.name==="duk_resolve_sales_return_quarantine"));
 const call=await page.evaluate(()=>window.__rpcCalls.find(x=>x.name==="duk_resolve_sales_return_quarantine"));
 assert.equal(call.args.p_business_id,"22222222-2222-4222-8222-222222222222");
 assert.equal(call.args.p_disposition_id,"quarantine-ci-46");
 assert.equal(call.args.p_quantity,0.5);
 assert.equal(call.args.p_resolution,"release");
 assert.equal(call.args.p_owner_confirmed,true);
 assert.match(call.args.p_idempotency_key,/^[0-9a-f-]{36}$/i);
 assert.equal(await page.evaluate(()=>window.__tableWrites.length),0);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized owner cannot release expired quarantine but can choose write-off",async()=>{
 const page=await signedInPage("window.__returnFixture=true;window.__returnExpired=true;window.__returnQuarantine=true;");
 await page.waitForFunction(()=>document.querySelector("#returnDispositionList").textContent.includes("Quarantine review"));
 const resolutionCard=page.locator("#returnDispositionList article").filter({hasText:"Quarantine review"});
 assert.equal(await resolutionCard.locator("select option[value=release]").isDisabled(),true);
 await resolutionCard.locator("select").selectOption("writeoff");
 await resolutionCard.locator("textarea").fill("Expired lot; owner approved write-off");
 await resolutionCard.locator("input[type=checkbox]").check();
 await resolutionCard.getByRole("button",{name:"Confirm quarantine resolution"}).click();
 await page.waitForFunction(()=>window.__rpcCalls.some(x=>x.name==="duk_resolve_sales_return_quarantine"));
 const call=await page.evaluate(()=>window.__rpcCalls.find(x=>x.name==="duk_resolve_sales_return_quarantine"));
 assert.equal(call.args.p_resolution,"writeoff");
 assert.equal(call.args.p_owner_confirmed,true);
 assert.equal(await page.evaluate(()=>window.__tableWrites.length),0);
 await page.close();
});


test("Android-sized quarantine owner queue shows ageing and expiry risk without stock writes",async()=>{
 const page=await signedInPage("window.__quarantineAlerts=[{business_id:'22222222-2222-4222-8222-222222222222',disposition_id:'q-alert-47',product_id:'p-en',product_name:'Rice',location_id:'loc-1',location_name:'Main Shop',lot_id:'lot-ci-45',lot_code:'B45-LOT-01',expires_on:'2027-01-10',remaining_quarantined_quantity:1,days_quarantined:17,days_until_expiry:11,review_status:'expiry_risk'}];");
 await page.locator("#refreshIntelligence").click();
 await page.waitForFunction(()=>document.querySelector("#intelligenceResults").textContent.includes("Returned stock quarantine"));
 const text=await page.locator("#intelligenceResults").innerText();
 assert.match(text,/Rice · Main Shop · lot B45-LOT-01 · pending 1/);
 assert.match(text,/17 days quarantined · expiry risk/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_return_quarantine_alerts"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.length),0);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized reorder recommendations label quarantine separately from saleable stock",async()=>{
 const page=await signedInPage("window.__reorderRecommendations=[{product_id:'p-en',location_id:'loc-1',product_name:'Rice',location_name:'Main Shop',available_quantity:1,quarantined_quantity:2,base_unit:'kg',suggested_quantity:4,avg_daily_demand_30d:0.5,supplier_lead_time_days:2,supplier_id:'sup-1',supplier_name:'CI Supplier',last_cost:10}];");
 await page.locator("#refreshProcurement").click();
 await page.waitForFunction(()=>document.querySelector("#reorderResults").textContent.includes("saleable stock 1 kg"));
 const text=await page.locator("#reorderResults").innerText();
 assert.match(text,/saleable stock 1 kg · quarantined 2/);
 assert.match(text,/base suggestion 4/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>x.table==="duk_reorder_recommendations"));
 assert.ok(reads.length>0);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.length),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized shop twin excludes quarantined and expired FEFO units from saleable stock",async()=>{
 const page=await signedInPage("window.__returnFixture=true;window.__returnQuarantine=true;");
 await page.locator("#refreshShopTwin").click();
 await page.waitForFunction(()=>document.querySelector("#shopTwinResults").textContent.includes("Quarantined units (not saleable)"));
 const text=await page.locator("#shopTwinResults").innerText();
 assert.match(text,/Saleable units\s+0/);
 assert.match(text,/Quarantined units \(not saleable\)\s+1/);
 assert.match(text,/saleable 0 kg · quarantined 1 · FEFO saleable 0 · ledger 3/);
 const reads=await page.evaluate(()=>window.__tableQueries.filter(x=>["duk_sales_return_lot_dispositions","duk_sales_return_quarantine_resolutions","duk_expiry_lots"].includes(x.table)));
 assert.ok(reads.length>=3);
 assert.ok(reads.every(x=>x.filters.some(f=>f.column==="business_id"&&f.value==="22222222-2222-4222-8222-222222222222")));
 assert.equal(await page.evaluate(()=>window.__tableWrites.length),0);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});


test("Android-sized stock count separates gross, quarantined and exact FEFO lot quantities",async()=>{
 const page=await signedInPage("window.__countQuarantineAlerts=[{remaining_quarantined_quantity:1}];window.__countLots=[{id:'lot-count-1',lot_code:'COUNT-LOT-A',expires_on:'2027-06-30',remaining_quantity:2,received_quantity:10}];");
 await page.locator("#countProduct").selectOption("p-en");
 await page.locator("#countLocation").selectOption("loc-1");
 await page.locator("#countQuantity").fill("1.5");
 await page.locator("#prepareCount").click();
 await page.locator("#countLot").selectOption("lot-count-1");
 await page.locator("#prepareCount").click();
 const preview=await page.locator("#countPreview").innerText();
 assert.match(preview,/Gross ledger: 3/);
 assert.match(preview,/Quarantined \(locked\): 1/);
 assert.match(preview,/Saleable ledger: 2/);
 assert.match(preview,/FEFO saleable: 2/);
 assert.match(preview,/lot COUNT-LOT-A/);
 assert.match(preview,/Variance: -0.5/);
 await page.locator("#countOwnerConfirm").check();
 await page.locator("#postCount").click();
 const calls=await page.evaluate(()=>window.__rpcCalls.filter(x=>x.name==="duk_post_stock_count_quarantine_aware"));
 assert.equal(calls.length,1);
 assert.equal(calls[0].args.p_expected_gross_quantity,3);
 assert.equal(calls[0].args.p_expected_quarantined_quantity,1);
 assert.equal(calls[0].args.p_lot_id,"lot-count-1");
 assert.equal(calls[0].args.p_expected_lot_quantity,2);
 assert.equal(calls[0].args.p_counted_quantity,1.5);
 assert.equal(calls[0].args.p_owner_confirmed,true);
 assert.equal(await page.evaluate(()=>window.__tableWrites.length),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});

test("Android-sized stock count blocks aggregate reconciliation for expiry-tracked stock",async()=>{
 const page=await signedInPage("window.__countLots=[{id:'lot-count-1',lot_code:'COUNT-LOT-A',expires_on:'2027-06-30',remaining_quantity:2,received_quantity:10}];");
 await page.locator("#countProduct").selectOption("p-en");
 await page.locator("#countLocation").selectOption("loc-1");
 await page.locator("#countQuantity").fill("2");
 await page.locator("#prepareCount").click();
 assert.match(await page.locator("#countStatus").innerText(),/Select the exact lot/);
 assert.equal(await page.locator("#postCount").isVisible(),false);
 assert.equal(await page.evaluate(()=>window.__rpcCalls.filter(x=>x.name==="duk_post_stock_count_quarantine_aware").length),0);
 assert.equal(await page.evaluate(()=>window.__tableWrites.length),0);
 assert.equal(await page.evaluate(()=>document.documentElement.clientWidth),393);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),393);
 await page.close();
});
