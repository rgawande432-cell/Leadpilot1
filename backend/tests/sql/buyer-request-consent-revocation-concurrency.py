import os
import threading
import uuid
import psycopg

database_url = os.environ["DATABASE_URL"]
lead_id = uuid.UUID("30000000-0000-0000-0000-000000000001")
business_id = uuid.UUID("10000000-0000-0000-0000-000000000001")

with psycopg.connect(database_url) as conn:
    conn.execute(
        "delete from public.leadpilot_notifications where lead_id = %s and notification_type = 'new_enquiry'",
        (lead_id,),
    )

barrier = threading.Barrier(2)
errors = []

def insert_same_notification():
    try:
        with psycopg.connect(database_url) as conn:
            barrier.wait(timeout=10)
            conn.execute(
                """
                insert into public.leadpilot_notifications
                  (business_id, lead_id, notification_type, title, message)
                values (%s, %s, 'new_enquiry', 'New buyer request',
                  'A buyer request matched your business. Review it in your CRM.')
                on conflict (lead_id, notification_type) where lead_id is not null
                do nothing
                """,
                (business_id, lead_id),
            )
    except Exception as exc:
        errors.append(exc)

threads = [threading.Thread(target=insert_same_notification) for _ in range(2)]
for thread in threads:
    thread.start()
for thread in threads:
    thread.join(timeout=20)
if any(thread.is_alive() for thread in threads):
    raise RuntimeError("Concurrent notification writers did not finish")
if errors:
    raise errors[0]

with psycopg.connect(database_url) as conn:
    count = conn.execute(
        "select count(*) from public.leadpilot_notifications where lead_id=%s and notification_type='new_enquiry'",
        (lead_id,),
    ).fetchone()[0]
if count != 1:
    raise AssertionError(f"Expected exactly one notification after concurrent retries, found {count}")

print("Concurrent duplicate notification retry test passed.")
