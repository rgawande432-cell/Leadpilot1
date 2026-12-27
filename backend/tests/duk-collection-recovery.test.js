import test from "node:test";
import assert from "node:assert/strict";
import {filterRecoveryQueue,sortRecoveryQueue,buildRecoveryQueueCsv} from "../../ai-dukaan/collection-recovery.js";
import {readFileSync} from "node:fs";
const ui=readFileSync(new URL("../../ai-dukaan-manager.html",import.meta.url),"utf8");
const rows=[
 {display_name:"Asha Stores",invoice_number:"INV-1",promised_date:"2026-12-01",recovery_band:"overdue_1_7_days",days_past_promise:5,promised_amount:500,recoverable_promise_amount:400,outstanding_balance:450,sale_id:"sale-1",followup_id:"f-1"},
 {display_name:"Build Mart",invoice_number:"INV-2",promised_date:"2026-11-01",recovery_band:"overdue_8_30_days",days_past_promise:18,promised_amount:1200,recoverable_promise_amount:900,outstanding_balance:1000,sale_id:"sale-2",followup_id:"f-2"},
 {display_name:"Long Due",invoice_number:"INV-3",promised_date:"2026-10-01",recovery_band:"overdue_over_30_days",days_past_promise:45,promised_amount:2500,recoverable_promise_amount:2000,outstanding_balance:2200,sale_id:"sale-3",followup_id:"f-3"}
];
test("recovery queue filters by band, promised-date range, overdue days and capped exposure",()=>{
 assert.deepEqual(filterRecoveryQueue(rows,{recoveryBand:"overdue_8_30_days"}).map(x=>x.sale_id),["sale-2"]);
 assert.deepEqual(filterRecoveryQueue(rows,{fromDate:"2026-11-01",toDate:"2026-12-01"}).map(x=>x.sale_id),["sale-1","sale-2"]);
 assert.deepEqual(filterRecoveryQueue(rows,{minDays:"20",minExposure:"1000"}).map(x=>x.sale_id),["sale-3"]);
});
test("recovery queue searches customer, invoice and sale identifiers case-insensitively",()=>{
 assert.deepEqual(filterRecoveryQueue(rows,{search:"BUILD"}).map(x=>x.sale_id),["sale-2"]);
 assert.deepEqual(filterRecoveryQueue(rows,{search:"inv-3"}).map(x=>x.sale_id),["sale-3"]);
 assert.deepEqual(filterRecoveryQueue(rows,{search:"sale-1"}).map(x=>x.sale_id),["sale-1"]);
 assert.deepEqual(filterRecoveryQueue(rows,{search:"not found"}),[]);
});
test("invalid ranges and negative or malformed thresholds fail closed",()=>{
 assert.deepEqual(filterRecoveryQueue(rows,{fromDate:"2026-12-02",toDate:"2026-12-01"}),[]);
 assert.deepEqual(filterRecoveryQueue(rows,{minDays:"-1"}),[]);
 assert.deepEqual(filterRecoveryQueue(rows,{minExposure:"-0.01"}),[]);
 assert.deepEqual(filterRecoveryQueue(rows,{minDays:"not-a-number"}),[]);
});
test("CSV exports only selected recovery fields and neutralizes spreadsheet formulas",()=>{
 const csv=buildRecoveryQueueCsv([{...rows[0],display_name:"=HYPERLINK(\"https://bad.example\")",note:"@SUM(1,2)"}]);
 assert.ok(csv.startsWith('"Customer","Invoice","Promise date"'));
 assert.match(csv,/'=HYPERLINK/);
 assert.match(csv,/'@SUM/);
 assert.match(csv,/\r\n/);
 assert.doesNotMatch(csv,/phone|email/i);
});
test("workspace exposes filtered read-only recovery export and never sends messages",()=>{
 assert.match(ui,/id="recoveryBandFilter"/);
 assert.match(ui,/id="exportRecoveryQueue"/);
 assert.match(ui,/id="recoverySearch"/);
 assert.match(ui,/id="recoverySort"/);
 assert.match(ui,/buildRecoveryQueueCsv\(rows\)/);
 assert.match(ui,/No messages or payments are sent/);
});

test("recovery queue sorting is deterministic for equal values and does not mutate source rows",()=>{
 const tied=[
  {...rows[0],display_name:"Zeta Stores",recoverable_promise_amount:500,days_past_promise:10,promised_date:"2026-11-01",sale_id:"sale-z"},
  {...rows[1],display_name:"Alpha Stores",recoverable_promise_amount:500,days_past_promise:10,promised_date:"2026-11-01",sale_id:"sale-a"},
  {...rows[2],display_name:"Beta Stores",recoverable_promise_amount:500,days_past_promise:10,promised_date:"2026-11-01",sale_id:"sale-b"}
 ];
 const original=tied.slice();
 assert.deepEqual(sortRecoveryQueue(tied,"exposure_desc").map(x=>x.sale_id),["sale-a","sale-b","sale-z"]);
 assert.deepEqual(sortRecoveryQueue(tied,"days_desc").map(x=>x.sale_id),["sale-a","sale-b","sale-z"]);
 assert.deepEqual(sortRecoveryQueue(tied,"promise_date_asc").map(x=>x.sale_id),["sale-a","sale-b","sale-z"]);
 assert.deepEqual(sortRecoveryQueue(tied,"source").map(x=>x.sale_id),["sale-z","sale-a","sale-b"]);
 assert.deepEqual(tied,original);
});
test("unknown recovery sort safely falls back to original source order",()=>{
 assert.deepEqual(sortRecoveryQueue(rows,"unexpected").map(x=>x.sale_id),rows.map(x=>x.sale_id));
 assert.deepEqual(sortRecoveryQueue(null,"days_desc"),[]);
});
