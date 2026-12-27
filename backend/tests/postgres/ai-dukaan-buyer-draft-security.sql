-- Disposable CI-only fixture for Batch 9 buyer draft data isolation.
-- This schema is never used by the application or a hosted Supabase project.
DROP SCHEMA IF EXISTS duk_whatsapp_test CASCADE;
CREATE SCHEMA duk_whatsapp_test;
REVOKE ALL ON SCHEMA duk_whatsapp_test FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA duk_whatsapp_test TO service_role;

CREATE TABLE duk_whatsapp_test.buyer_requests (
  id uuid PRIMARY KEY,
  phone text NOT NULL,
  consent_text text NOT NULL,
  consent_at timestamptz NOT NULL,
  contact_verified_at timestamptz,
  contact_verified_channel text,
  consent_revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE duk_whatsapp_test.matches (
  request_id uuid NOT NULL,
  business_id uuid NOT NULL,
  lead_id uuid NOT NULL,
  UNIQUE(request_id,business_id),
  UNIQUE(lead_id)
);
ALTER TABLE duk_whatsapp_test.buyer_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE duk_whatsapp_test.matches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON duk_whatsapp_test.buyer_requests,duk_whatsapp_test.matches FROM PUBLIC,anon,authenticated;
GRANT SELECT ON duk_whatsapp_test.buyer_requests,duk_whatsapp_test.matches TO service_role;

INSERT INTO duk_whatsapp_test.buyer_requests(id,phone,consent_text,consent_at,contact_verified_at,contact_verified_channel)
VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','919876543210',
 'I request UrbanLeads to share my requirement and contact details with up to five relevant local businesses that have opted in to receive enquiries, so they can respond to this request.',
 now(),now(),'phone');
INSERT INTO duk_whatsapp_test.matches(request_id,business_id,lead_id)
VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

DO $$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='duk_whatsapp_test.buyer_requests'::regclass) THEN
    RAISE EXCEPTION 'Buyer request fixture must have RLS enabled';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='duk_whatsapp_test.matches'::regclass) THEN
    RAISE EXCEPTION 'Buyer match fixture must have RLS enabled';
  END IF;
  IF has_table_privilege('anon','duk_whatsapp_test.buyer_requests','SELECT')
     OR has_table_privilege('authenticated','duk_whatsapp_test.buyer_requests','SELECT')
     OR has_table_privilege('anon','duk_whatsapp_test.matches','SELECT')
     OR has_table_privilege('authenticated','duk_whatsapp_test.matches','SELECT') THEN
    RAISE EXCEPTION 'Private buyer request or match table is readable by browser roles';
  END IF;
  IF NOT has_table_privilege('service_role','duk_whatsapp_test.buyer_requests','SELECT')
     OR NOT has_table_privilege('service_role','duk_whatsapp_test.matches','SELECT') THEN
    RAISE EXCEPTION 'Private edge-function service role is missing required read access';
  END IF;
  BEGIN
    INSERT INTO duk_whatsapp_test.matches(request_id,business_id,lead_id)
    VALUES('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','22222222-2222-4222-8222-222222222222','cccccccc-cccc-4ccc-8ccc-cccccccccccc');
    RAISE EXCEPTION 'Duplicate request/business match was accepted';
  EXCEPTION WHEN unique_violation THEN
    NULL;
  END;
END $$;
