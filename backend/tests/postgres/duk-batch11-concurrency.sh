#!/usr/bin/env bash
set -euo pipefail
# Concurrent duplicate SKU protection against the disposable CI PostgreSQL database only.
tmpdir="$(mktemp -d)"
trap 'rm -rf "$tmpdir"' EXIT
insert_same_sku() {
  local n="$1"
  psql -X -v ON_ERROR_STOP=1 -Atq >"$tmpdir/import-$n.log" 2>&1 <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
insert into public.duk_products(business_id,name,sku,base_unit)
values ('22222222-2222-4222-8222-222222222222','Batch 11 concurrent import $n','B11-CONCURRENT-DUP-SKU','bag');
SQL
}
pids=()
for n in 1 2; do (insert_same_sku "$n") & pids+=("$!"); done
successes=0
failures=0
for pid in "${pids[@]}"; do if wait "$pid"; then successes=$((successes+1)); else failures=$((failures+1)); fi; done
count="$(psql -X -Atq -c "select count(*) from public.duk_products where business_id='22222222-2222-4222-8222-222222222222' and sku='B11-CONCURRENT-DUP-SKU'")"
if [[ "$successes" != "1" || "$failures" != "1" || "$count" != "1" ]]; then
  echo "Concurrent duplicate SKU invariant failed: success=$successes failure=$failures rows=$count" >&2
  cat "$tmpdir"/*.log >&2
  exit 1
fi
echo "Batch 11 concurrent duplicate SKU test passed: one insert accepted, one rejected, one row persisted."
