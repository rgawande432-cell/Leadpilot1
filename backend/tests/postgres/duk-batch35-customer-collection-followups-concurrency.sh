#!/usr/bin/env bash
set -euo pipefail
sale_id="$(psql -X -q -v ON_ERROR_STOP=1 -At -c "select id from public.duk_sales where business_id='22222222-2222-4222-8222-222222222222' and invoice_number='B35-ISOLATED-001'")"
[[ -n "$sale_id" ]] || { echo "dedicated Batch35 disposable invoice fixture missing" >&2; exit 1; }
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
# Eight concurrent retries share one idempotency key and must persist one event.
for n in $(seq 1 8); do
 (psql -q -v ON_ERROR_STOP=1 -At <<SQL >"$tmp/write-$n"
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_record_customer_collection_followup(
 '22222222-2222-4222-8222-222222222222','$sale_id'::uuid,
 current_date+14,25,'Concurrent retry test','batch35-concurrent-key-002',true
) ->> 'followup_id';
SQL
 ) &
done
wait
expected="$(tail -n 1 "$tmp/write-1")"
[[ -n "$expected" ]] || { echo "concurrent RPC returned no follow-up id" >&2; exit 1; }
for n in $(seq 2 8); do
 actual="$(tail -n 1 "$tmp/write-$n")"
 [[ "$actual" == "$expected" ]] || { echo "concurrent idempotency mismatch: $actual != $expected" >&2; exit 1; }
done
count="$(psql -q -v ON_ERROR_STOP=1 -At -c "select count(*) from public.duk_customer_collection_followups where idempotency_key='batch35-concurrent-key-002'")"
[[ "$count" == "1" ]] || { echo "expected one idempotent follow-up row, got $count" >&2; exit 1; }
foreign="$(psql -q -v ON_ERROR_STOP=1 -At <<'SQL'
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
select count(*) from public.duk_customer_collection_followups where business_id='22222222-2222-4222-8222-222222222222';
SQL
)"
foreign="$(echo "$foreign" | tail -n 1)"
[[ "$foreign" == "0" ]] || { echo "foreign tenant follow-up rows: $foreign" >&2; exit 1; }
echo "8 concurrent owner RPC retries returned $expected and persisted one row; foreign tenant returned 0 rows."

# Different idempotency keys must serialize against the same invoice balance.
# The same-key test above has already promised 25; two 40 promises exceed
# the remaining 75, while either request is independently affordable.
pids=()
for key in batch35-distinct-key-A batch35-distinct-key-B; do
 (
  psql -q -v ON_ERROR_STOP=1 -At <<SQL
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select public.duk_record_customer_collection_followup(
 '22222222-2222-4222-8222-222222222222','$sale_id'::uuid,
 current_date+15,40,'Concurrent distinct-key limit test','$key',true
);
SQL
 ) >"$tmp/$key.log" 2>&1 &
 pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid" || true; done
distinct_success=0
for key in batch35-distinct-key-A batch35-distinct-key-B; do
 if grep -q 'ERROR:' "$tmp/$key.log"; then :; else distinct_success=$((distinct_success+1)); fi
done
distinct_rows="$(psql -q -v ON_ERROR_STOP=1 -At -c "select count(*) from public.duk_customer_collection_followups where idempotency_key in ('batch35-distinct-key-A','batch35-distinct-key-B')")"
[[ "$distinct_success" == "1" && "$distinct_rows" == "1" ]] || {
 echo "distinct-key invoice over-promise guard failed: successes=$distinct_success rows=$distinct_rows" >&2
 cat "$tmp"/batch35-distinct-key-*.log >&2
 exit 1
}
echo "Distinct-key invoice promise guard accepted exactly one 40-unit promise; one row persisted."

