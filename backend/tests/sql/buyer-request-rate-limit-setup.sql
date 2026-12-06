CREATE EXTENSION IF NOT EXISTS pgcrypto;
DO $$ BEGIN
  CREATE ROLE anon NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE ROLE authenticated NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE ROLE service_role NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE ROLE supabase_admin NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Simulate Supabase's broad legacy defaults so the hardening migration is tested.
GRANT CREATE ON SCHEMA public TO supabase_admin;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;

CREATE SCHEMA IF NOT EXISTS cron;
CREATE TABLE IF NOT EXISTS cron.job (
  jobid bigserial PRIMARY KEY,
  jobname text,
  schedule text,
  command text
);
CREATE OR REPLACE FUNCTION cron.unschedule(p_jobid bigint)
RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM cron.job WHERE jobid = p_jobid;
  RETURN FOUND;
END $$;
CREATE OR REPLACE FUNCTION cron.schedule(p_jobname text,p_schedule text,p_command text)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_id bigint;
BEGIN
  INSERT INTO cron.job(jobname,schedule,command)
  VALUES(p_jobname,p_schedule,p_command) RETURNING jobid INTO v_id;
  RETURN v_id;
END $$;

CREATE TABLE public.businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  business_type text,
  niche text,
  description text,
  location text,
  services text[] DEFAULT '{}',
  public_listing_enabled boolean DEFAULT false,
  buyer_requests_enabled boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);
CREATE TABLE public.leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL,
  name text,
  phone text,
  email text,
  message text,
  source text,
  status text,
  score integer,
  intent_level text,
  score_breakdown jsonb,
  score_reasons jsonb,
  score_disclaimer text,
  qualification_status text,
  qualification_notes text,
  consent_at timestamptz,
  consent_text text,
  customer_location text,
  intent_summary text,
  created_at timestamptz DEFAULT now()
);
CREATE TABLE public.urbanleads_buyer_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL,
  requirement text NOT NULL,
  customer_location text NOT NULL,
  budget text,
  timeline text,
  customer_name text NOT NULL,
  phone text,
  email text,
  contact_hash text NOT NULL,
  dedupe_key text NOT NULL UNIQUE,
  consent_at timestamptz,
  consent_text text,
  matched_business_count integer DEFAULT 0,
  created_at timestamptz DEFAULT now()
);
CREATE TABLE public.urbanleads_buyer_request_matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL,
  business_id uuid NOT NULL,
  lead_id uuid NOT NULL,
  match_score integer NOT NULL
);
