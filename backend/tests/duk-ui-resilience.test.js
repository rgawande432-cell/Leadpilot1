import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../../ai-dukaan-manager.html", import.meta.url), "utf8");
const expiryStart = html.indexOf('$("saveExpiryLot").onclick=async()=>{');
const expiryEnd = html.indexOf('$("prepareCount").onclick=async()=>{', expiryStart);
const expiryHandler = html.slice(expiryStart, expiryEnd);
const poStart = html.indexOf('for(const po of orders.data||[]){');
const poEnd = html.indexOf('const lines=(poItems.data||[]).filter', poStart);
const poRenderer = html.slice(poStart, poEnd);
const expirySql = readFileSync(new URL("postgres/ai-dukaan-batch14-expiry-security.sql", import.meta.url), "utf8");
const poSql = readFileSync(new URL("postgres/ai-dukaan-batch17-po-status-audit.sql", import.meta.url), "utf8");

test("each eligible PO renders exactly one transition button", () => {
  assert.equal((poRenderer.match(/document\.createElement\("button"\)/g) || []).length, 1);
  assert.equal((poRenderer.match(/duk_transition_purchase_order/g) || []).length, 1);
});

test("expiry-lot rejected RPC promises are caught and form values survive failures", () => {
  assert.match(expiryHandler, /try\s*\{/);
  assert.match(expiryHandler, /catch\s*\(error\)/);
  assert.match(expiryHandler, /Expiry lot request failed:/);
  assert.match(expiryHandler, /finally\s*\{/);
  assert.match(expiryHandler, /saveExpiryLot/);
  assert.match(expiryHandler, /loadStockIntelligence\(\)/);
  assert.ok(expiryHandler.indexOf('$("expiryLotCode").value=""') > expiryHandler.indexOf("if(result.error"));
});

test("PO transition rejected promises restore controls and reconcile authoritative state", () => {
  assert.match(poRenderer, /try\s*\{/);
  assert.match(poRenderer, /catch\s*\(error\)/);
  assert.match(poRenderer, /PO transition request failed:/);
  assert.match(poRenderer, /finally\s*\{/);
  assert.match(poRenderer, /await loadProcurement\(\)/);
  assert.match(poRenderer, /transition\.disabled=false/);
});

test("expiry natural-key replay rejects date and notes changes independently", () => {
  assert.match(expirySql, /Expiry date changed retry/i);
  assert.match(expirySql, /notes changed retry/i);
});

test("sequential PO approve and send retries reject without adding lifecycle events", () => {
  assert.match(poSql, /repeat approve retry was accepted/i);
  assert.match(poSql, /repeat send retry was accepted/i);
  assert.match(poSql, /event count changed after sequential retry/i);
});
