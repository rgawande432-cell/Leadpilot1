#!/usr/bin/env bash
set -euo pipefail
expected="$(psql -q -v ON_ERROR_STOP=1 -At -c "select count(*) from public.duk_customer_account_activity where business_id='22222222-2222-4222-8222-222222222222'")"
test -n "$expected"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
for n in $(seq 1 8); do
 (
  psql -q -v ON_ERROR_STOP=1 -At <<'SQL' >"$tmp/read-$n"
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false);
select count(*) from public.duk_customer_account_activity
 where business_id='22222222-2222-4222-8222-222222222222';
reset role;
SQL
 ) &
done
wait
for n in $(seq 1 8); do
 actual="$(tail -n 1 "$tmp/read-$n")"
 if [[ "$actual" != "$expected" ]]; then
  echo "concurrent read $n returned $actual rows; expected $expected" >&2
  exit 1
 fi
done
foreign="$(psql -q -v ON_ERROR_STOP=1 -At <<'SQL'
set role authenticated;
select set_config('request.jwt.claim.sub','33333333-3333-4333-8333-333333333333',false);
select count(*) from public.duk_customer_account_activity
 where business_id='22222222-2222-4222-8222-222222222222';
reset role;
SQL
)"
foreign="$(printf '%s\\n' "$foreign" | tail -n 1)"
if [[ "$foreign" != "0" ]]; then echo "foreign tenant saw $foreign activity rows" >&2; exit 1; fi
echo "8 concurrent tenant-scoped activity reads returned $expected rows; foreign tenant returned 0."
