\set ON_ERROR_STOP on

-- Fully disposable PostgreSQL integration fixture.
-- Apply the real historical buyer-request migrations needed by PR #239, then
-- apply the exact PR migration. No production database or live buyer data.
DO $roles$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
END $roles$;

-- Minimal pg_cron-compatible disposable stub for the historical migration.
CREATE SCHEMA cron;
CREATE TABLE cron.job(jobid bigserial PRIMARY KEY, jobname text);
CREATE FUNCTION cron.schedule(text,text,text) RETURNS bigint LANGUAGE sql AS $cron$ SELECT 1::bigint $cron$;
CREATE FUNCTION cron.unschedule(bigint) RETURNS boolean LANGUAGE sql AS $cron$ SELECT true $cron$;

CREATE TABLE public.businesses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL,
 business_type text, niche text, description text, location text,
 services text[] DEFAULT '{}', public_listing_enabled boolean DEFAULT false,
 buyer_requests_enabled boolean DEFAULT false, created_at timestamptz DEFAULT now()
);
CREATE TABLE public.leads (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES public.businesses(id),
 name text, phone text, email text, message text, source text, status text, score integer,
 intent_level text, score_breakdown jsonb, score_reasons jsonb, score_disclaimer text,
 qualification_status text, qualification_notes text, consent_at timestamptz, consent_text text,
 customer_location text, intent_summary text
);
CREATE TABLE public.leadpilot_followups (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL,
 lead_id uuid NOT NULL, lead_reference text, due_at timestamptz, note text
);

\ir ../../../supabase/migrations/20261202130000_urbanleads_opt_in_buyer_request_engine.sql
\ir ../../../supabase/migrations/20261206120000_urbanleads_buyer_request_rate_limit_lock.sql
\ir ../../../supabase/migrations/20261218120000_unicode_buyer_request_matching.sql

-- The migration under test replaces this existing matcher function.
CREATE FUNCTION public.match_pending_urbanleads_buyer_requests(integer DEFAULT 50)
RETURNS jsonb LANGUAGE sql AS $$ SELECT '{"processed_requests":0,"new_matches":0}'::jsonb $$;

\ir ../../../supabase/migrations/20261229100000_require_buyer_requirement_overlap.sql

INSERT INTO public.businesses(id,name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
SELECT ('10000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,
       'Pune ReadyMix '||i,'Ready Mix Concrete','Concrete',
       'Ready mix concrete supply slab foundation delivery','Pune, Maharashtra',
       ARRAY['ready mix concrete','slab foundation'],true,true
FROM generate_series(1,7) i;
INSERT INTO public.businesses(name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
VALUES
 ('Mumbai ReadyMix','Ready Mix Concrete','Concrete','ready mix concrete slab foundation','Mumbai, Maharashtra',ARRAY['ready mix concrete'],true,true),
 ('Opted out ReadyMix','Ready Mix Concrete','Concrete','ready mix concrete slab foundation','Pune, Maharashtra',ARRAY['ready mix concrete'],true,false),
 ('Category only','Ready Mix Concrete','Concrete','ready mix concrete supplier','Pune, Maharashtra',ARRAY['ready mix concrete'],true,true);

DO $assertions$
DECLARE r jsonb; rid uuid; n integer;
BEGIN
  -- Category + requirement overlap + locality + explicit consent metadata.
  r := public.submit_urbanleads_buyer_request(jsonb_build_object(
    'category','Ready Mix Concrete',
    'requirement','Need ready mix concrete for slab foundation delivery',
    'customer_location','Pune, Maharashtra',
    'customer_name','Disposable Fixture Buyer','phone','9000000001',
    'contact_hash',repeat(md5('fixture-contact-a'),2),
    'dedupe_key',repeat(md5('fixture-dedupe-a'),2),
    'consent_at',now()
  ));
  IF (r->>'matched_business_count')::int <> 5 THEN
    RAISE EXCEPTION 'Expected max-five eligible matches, got %',r;
  END IF;
  rid := (r->>'request_id')::uuid;
  SELECT count(*) INTO n FROM public.urbanleads_buyer_request_matches WHERE request_id=rid;
  IF n<>5 THEN RAISE EXCEPTION 'Expected exactly five match rows, got %',n; END IF;
  IF EXISTS (
    SELECT 1 FROM public.urbanleads_buyer_request_matches m
    JOIN public.businesses b ON b.id=m.business_id
    WHERE m.request_id=rid AND (b.location<>'Pune, Maharashtra' OR NOT b.buyer_requests_enabled OR NOT b.public_listing_enabled)
  ) THEN RAISE EXCEPTION 'Locality or opt-in filter was bypassed'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.urbanleads_buyer_requests
    WHERE id=rid AND consent_at IS NOT NULL AND consent_text ILIKE '%consent%'
  ) THEN RAISE EXCEPTION 'Consent evidence was not retained'; END IF;

  -- No requirement overlap: category-only supplier must not be matched.
  r := public.submit_urbanleads_buyer_request(jsonb_build_object(
    'category','Ready Mix Concrete','requirement','Need terrazzo flooring installation for indoor renovation',
    'customer_location','Pune, Maharashtra','customer_name','No overlap buyer','phone','9000000002',
    'contact_hash',repeat(md5('fixture-contact-b'),2),'dedupe_key',repeat(md5('fixture-dedupe-b'),2),'consent_at',now()
  ));
  IF (r->>'matched_business_count')::int<>0 OR coalesce((r->>'pending_match')::boolean,false)<>true THEN
    RAISE EXCEPTION 'No-overlap request must remain pending and unmatched: %',r;
  END IF;
  rid := (r->>'request_id')::uuid;
  IF NOT EXISTS(SELECT 1 FROM public.urbanleads_buyer_requests WHERE id=rid) THEN
    RAISE EXCEPTION 'No-match consented request was deleted instead of retained';
  END IF;

  -- A later eligible business should receive the retained request via pending matcher.
  INSERT INTO public.businesses(name,business_type,niche,description,location,services,public_listing_enabled,buyer_requests_enabled)
  VALUES('Later Flooring Supplier','Ready Mix Concrete','Concrete','ready mix concrete terrazzo flooring installation',
         'Pune, Maharashtra',ARRAY['terrazzo flooring installation'],true,true);
  r := public.match_pending_urbanleads_buyer_requests(50);
  SELECT count(*) INTO n FROM public.urbanleads_buyer_request_matches WHERE request_id=rid;
  IF n<>1 THEN RAISE EXCEPTION 'Pending matcher failed to add newly eligible business; result %, rows %',r,n; END IF;

  -- A different locality must not inherit Pune suppliers.
  r := public.submit_urbanleads_buyer_request(jsonb_build_object(
    'category','Ready Mix Concrete','requirement','Need ready mix concrete slab foundation',
    'customer_location','Nashik, Maharashtra','customer_name','Wrong locality buyer','phone','9000000003',
    'contact_hash',repeat(md5('fixture-contact-c'),2),'dedupe_key',repeat(md5('fixture-dedupe-c'),2),'consent_at',now()
  ));
  IF (r->>'matched_business_count')::int<>0 THEN
    RAISE EXCEPTION 'Cross-locality match unexpectedly occurred: %',r;
  END IF;
END $assertions$;

SELECT 'PASS: actual PR #239 migration applied; direct submit and pending matcher verified for category/requirement overlap, locality, opt-in, consent metadata, max-five and retained no-match retry.' AS result;
