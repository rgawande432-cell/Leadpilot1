-- AI Dukaan Manager security hardening: raw ledger posting is internal-only.
-- Authenticated owners must use owner-confirmed inventory-document or stock-count RPCs.
-- SECURITY DEFINER wrappers execute this function as their owner; CI verifies that path.
begin;

revoke all on function public.duk_post_stock_transaction(uuid,uuid,text,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.duk_post_stock_transaction(uuid,uuid,text,text,jsonb)
  to service_role;

comment on function public.duk_post_stock_transaction(uuid,uuid,text,text,jsonb) is
  'Internal stock-ledger primitive. Authenticated clients must use duk_post_inventory_document or duk_post_stock_count.';

commit;
