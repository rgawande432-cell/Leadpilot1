#!/usr/bin/env bash
set -euo pipefail
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
for n in $(seq 1 8); do
 (psql -q -v ON_ERROR_STOP=1 -At <<'SQL' >"$tmp/read-$n"
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select count(*)||':'||coalesce(sum(promised_amount),0)
 from public.duk_customer_collection_followup_status
 where business_id='22222222-2222-4222-8222-222222222222';
SQL
 ) &
done
wait
expected="$(tail -n 1 "$tmp/read-1")"
[[ "$expected" == *:* ]] || { echo "missing collection promise status read" >&2; exit 1; }
for n in $(seq 2 8); do
 actual="$(tail -n 1 "$tmp/read-$n")"
 [[ "$actual" == "$expected" ]] || { echo "concurrent status read mismatch: $actual != $expected" >&2; exit 1; }
done
foreign="$(psql -q -v ON_ERROR_STOP=1 -At <<'SQL'
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
select count(*) from public.duk_customer_collection_followup_status
 where business_id='22222222-2222-4222-8222-222222222222';
SQL
)"
foreign="$(echo "$foreign" | tail -n 1)"
[[ "$foreign" == "0" ]] || { echo "foreign tenant status rows: $foreign" >&2; exit 1; }
echo "8 concurrent owner status reads stable ($expected); foreign tenant returned 0 rows."
