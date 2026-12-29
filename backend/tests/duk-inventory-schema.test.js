import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const migrationPath = resolve(process.cwd(), "../supabase/migrations/20261224130000_ai_dukaan_inventory_foundation.sql");
const sql = readFileSync(migrationPath, "utf8");

test("AI Dukaan inventory migration creates shop-scoped catalogue and inventory tables", () => {
  for (const table of [
    "duk_categories", "duk_products", "duk_product_barcodes",
    "duk_inventory_locations", "duk_stock_transactions",
    "duk_stock_balances", "duk_stock_movements"
  ]) assert.match(sql, new RegExp("create table if not exists public\\." + table + "\\b", "i"));
  assert.match(sql, /references public\.businesses\(id\) on delete cascade/i);
});

test("catalogue relationships enforce same-business ownership with composite foreign keys", () => {
  assert.match(sql, /foreign key \(business_id, category_id\)[\s\S]*references public\.duk_categories\(business_id, id\)/i);
  assert.match(sql, /foreign key \(business_id, product_id\)[\s\S]*references public\.duk_products\(business_id, id\)/i);
  assert.match(sql, /unique \(business_id, barcode\)/i);
  assert.match(sql, /duk_products_business_sku_uq/i);
});

test("stock ledger is append-only and stock balances cannot go negative", () => {
  assert.match(sql, /create trigger duk_stock_movements_immutable[\s\S]*before update or delete/i);
  assert.match(sql, /create trigger duk_stock_transactions_immutable[\s\S]*before update or delete/i);
  assert.match(sql, /check \(quantity >= 0\)/i);
  assert.match(sql, /negative stock is blocked/i);
  assert.match(sql, /transaction type requires a positive quantity delta/i);
  assert.match(sql, /transaction type requires a negative quantity delta/i);
});

test("stock posting is owner-checked, transactional and idempotent", () => {
  assert.match(sql, /security definer[\s\S]*set search_path = pg_catalog, public/i);
  assert.match(sql, /b\.owner_user_id = v_user_id/i);
  assert.match(sql, /unique \(business_id, idempotency_key\)/i);
  assert.match(sql, /on conflict \(business_id, idempotency_key\) do nothing/i);
  assert.match(sql, /idempotency key was already used with a different request/i);
  assert.match(sql, /for update/i);
});

test("new tables enable RLS and keep stock writes behind the secure RPC", () => {
  for (const table of [
    "duk_categories", "duk_products", "duk_product_barcodes",
    "duk_inventory_locations", "duk_stock_transactions",
    "duk_stock_balances", "duk_stock_movements"
  ]) assert.match(sql, new RegExp("alter table public\\." + table + " enable row level security", "i"));
  assert.match(sql, /grant select on public\.duk_stock_transactions, public\.duk_stock_balances,[\s\S]*public\.duk_stock_movements to authenticated/i);
  assert.doesNotMatch(sql, /grant (?:insert|update|delete|all)[\s\S]{0,100}on public\.duk_stock_transactions[\s\S]{0,120}to authenticated/i);
});

const profitReturns = readFileSync(resolve(process.cwd(), "../supabase/migrations/20261229100000_ai_dukaan_profit_returns.sql"), "utf8");
test("profit summary reconciles posted sale returns into net units, revenue, cost and profit", () => {
  assert.match(profitReturns, /duk_sales_returns[\s\S]*duk_sales_return_items/i);
  assert.match(profitReturns, /stock_transaction_id is not null/i);
  for (const field of ["returned_units", "net_revenue", "net_cost_of_goods", "net_gross_profit", "unit_cost_snapshot"]) assert.match(profitReturns, new RegExp(field));
});


test("reorder demand subtracts posted returns per original sale without multiplying sale lines", () => {
  assert.match(profitReturns, /create or replace view public\.duk_demand_intelligence[\s\S]*with returned as[\s\S]*group by r\.business_id,r\.sale_id,ri\.product_id[\s\S]*greatest\(si\.quantity-coalesce\(r\.returned_units,0\),0\)/i);
  assert.match(profitReturns, /units_sold_30d[\s\S]*units_sold_90d[\s\S]*avg_daily_demand_30d/i);
});
