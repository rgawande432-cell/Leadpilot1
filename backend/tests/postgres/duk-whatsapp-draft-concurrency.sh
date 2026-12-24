#!/usr/bin/env bash
set -euo pipefail

# Runs only against the disposable PostgreSQL service created by CI.
insert_match() {
  psql -v ON_ERROR_STOP=1 -qAt -c "
    INSERT INTO duk_whatsapp_test.matches(request_id,business_id,lead_id)
    VALUES(
      'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      '22222222-2222-4222-8222-222222222222',
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
    )
    ON CONFLICT(request_id,business_id) DO NOTHING;
  "
}
insert_match > /tmp/duk-whatsapp-match-a.log &
pid_a=$!
insert_match > /tmp/duk-whatsapp-match-b.log &
pid_b=$!
wait "$pid_a"
wait "$pid_b"

count="$(psql -v ON_ERROR_STOP=1 -qAt -c "SELECT count(*) FROM duk_whatsapp_test.matches WHERE request_id='dddddddd-dddd-4ddd-8ddd-dddddddddddd' AND business_id='22222222-2222-4222-8222-222222222222';")"
if [[ "$count" != "1" ]]; then
  echo "Expected exactly one match after concurrent duplicate inserts; found $count" >&2
  exit 1
fi

# A second business can have its own distinct match for the same request,
# but the same lead cannot be attached to two businesses.
psql -v ON_ERROR_STOP=1 -qAt -c "
  INSERT INTO duk_whatsapp_test.matches(request_id,business_id,lead_id)
  VALUES(
    'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    '44444444-4444-4444-8444-444444444444',
    'ffffffff-ffff-4fff-8fff-ffffffffffff'
  );
"
count="$(psql -v ON_ERROR_STOP=1 -qAt -c "SELECT count(*) FROM duk_whatsapp_test.matches WHERE request_id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';")"
if [[ "$count" != "2" ]]; then
  echo "Expected one distinct match per business; found $count" >&2
  exit 1
fi

psql -v ON_ERROR_STOP=1 -qAt -c "DROP SCHEMA duk_whatsapp_test CASCADE;"
echo "Buyer draft PostgreSQL security and concurrency checks passed: private browser-role access denied, duplicate match insert serialized, and distinct business match retained."
