import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {applyOpenPurchaseOrderCoverage} from "../../ai-dukaan/procurement-planner.js";
const recommendations=[
 {product_id:"rice",location_id:"shop",suggested_quantity:40},
 {product_id:"soap",location_id:"shop",suggested_quantity:12},
 {product_id:"rice",location_id:"warehouse",suggested_quantity:25}
];
const orders=[
 {id:"draft",status:"draft",location_id:"shop"},
 {id:"sent",status:"sent",location_id:"shop"},
 {id:"partial",status:"partially_received",location_id:"shop"},
 {id:"approved-other",status:"approved",location_id:"warehouse"},
 {id:"cancelled",status:"cancelled",location_id:"shop"},
 {id:"received",status:"received",location_id:"shop"}
];
const items=[
 {purchase_order_id:"draft",product_id:"rice",ordered_quantity:100,received_quantity:0},
 {purchase_order_id:"sent",product_id:"rice",ordered_quantity:20,received_quantity:5},
 {purchase_order_id:"partial",product_id:"rice",ordered_quantity:10,received_quantity:8},
 {purchase_order_id:"approved-other",product_id:"rice",ordered_quantity:10,received_quantity:0},
 {purchase_order_id:"cancelled",product_id:"rice",ordered_quantity:100,received_quantity:0},
 {purchase_order_id:"received",product_id:"rice",ordered_quantity:100,received_quantity:100},
 {purchase_order_id:"sent",product_id:"soap",ordered_quantity:5,received_quantity:0}
];
test("subtracts only unreceived quantities on approved/sent/partially received POs",()=>{
 const result=applyOpenPurchaseOrderCoverage(recommendations,orders,items);
 assert.deepEqual(result.map(x=>x.open_po_quantity),[17,5,10]);
 assert.deepEqual(result.map(x=>x.net_suggested_quantity),[23,7,15]);
 assert.equal(result[0].reorder_covered,false);
});
test("fully covered recommendation becomes zero and is marked covered",()=>{
 const result=applyOpenPurchaseOrderCoverage([{product_id:"soap",location_id:"shop",suggested_quantity:5}],orders,items);
 assert.equal(result[0].net_suggested_quantity,0);
 assert.equal(result[0].reorder_covered,true);
});
test("coverage is scoped to product and location and ignores draft, cancelled and received orders",()=>{
 const result=applyOpenPurchaseOrderCoverage(recommendations,orders,items);
 assert.equal(result[2].open_po_quantity,10);
 assert.equal(result[1].open_po_quantity,5);
});
test("malformed and negative quantities fail closed without mutating source data",()=>{
 const bad=[{purchase_order_id:"sent",product_id:"rice",ordered_quantity:"bad",received_quantity:-2}];
 const before=JSON.stringify(bad);
 const result=applyOpenPurchaseOrderCoverage([{product_id:"rice",location_id:"shop",suggested_quantity:"bad"}],orders,bad);
 assert.equal(result[0].open_po_quantity,0);
 assert.equal(result[0].net_suggested_quantity,0);
 assert.equal(JSON.stringify(bad),before);
});
test("caps received quantity at ordered quantity and prevents negative commitments",()=>{
 const result=applyOpenPurchaseOrderCoverage([{product_id:"rice",location_id:"shop",suggested_quantity:10}],orders,
  [{purchase_order_id:"sent",product_id:"rice",ordered_quantity:5,received_quantity:99}]);
 assert.equal(result[0].open_po_quantity,0);
 assert.equal(result[0].net_suggested_quantity,10);
});
test("missing inputs return safe empty output",()=>{
 assert.deepEqual(applyOpenPurchaseOrderCoverage(null,null,null),[]);
});

test("reorder coverage loads all paginated PO and recommendation rows instead of truncating at the first page",()=>{
 const html=readFileSync(new URL("../../ai-dukaan-manager.html",import.meta.url),"utf8");
 assert.ok(html.includes("async function fetchAllBusinessRows(table,columns,orderColumns,pageSize=500)"));
 assert.ok(html.includes('fetchAllBusinessRows("duk_reorder_recommendations","*",["product_id","location_id"])'));
 assert.ok(html.includes('fetchAllBusinessRows("duk_purchase_orders","id,supplier_id,location_id,status,subtotal,expected_delivery_date,created_at",["created_at","id"])'));
 assert.ok(html.includes('fetchAllBusinessRows("duk_purchase_order_items","id,purchase_order_id,product_id,ordered_quantity,received_quantity,unit_cost","id")'));
 assert.ok(html.includes("exceeds the 100,000-row safety limit"));
});
