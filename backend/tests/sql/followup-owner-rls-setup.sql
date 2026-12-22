CREATE EXTENSION IF NOT EXISTS pgcrypto;
DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
GRANT USAGE ON SCHEMA auth TO PUBLIC;
GRANT EXECUTE ON FUNCTION auth.uid() TO PUBLIC;

CREATE TABLE public.businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL,
  name text NOT NULL
);
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners can view businesses" ON public.businesses
  FOR SELECT TO authenticated
  USING (owner_user_id = (SELECT auth.uid()));
GRANT SELECT ON public.businesses TO authenticated;

CREATE TABLE public.leadpilot_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id),
  lead_reference text NOT NULL,
  due_at timestamptz NOT NULL DEFAULT now(),
  note text
);
ALTER TABLE public.leadpilot_followups ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner manages followups" ON public.leadpilot_followups
  FOR ALL
  USING (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = leadpilot_followups.business_id
      AND b.owner_user_id = (SELECT auth.uid())
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = leadpilot_followups.business_id
      AND b.owner_user_id = (SELECT auth.uid())
  ));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.leadpilot_followups TO authenticated;

INSERT INTO public.businesses(id,owner_user_id,name) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','Owner A Business'),
('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','22222222-2222-4222-8222-222222222222','Owner B Business');
INSERT INTO public.leadpilot_followups(id,business_id,lead_reference)
VALUES
('cccccccc-cccc-4ccc-8ccc-cccccccccccc','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','lead-a'),
('dddddddd-dddd-4ddd-8ddd-dddddddddddd','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','lead-b');
