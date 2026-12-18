DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
CREATE TABLE public.businesses (id uuid PRIMARY KEY, owner_user_id uuid NOT NULL);
CREATE TABLE public.leads (id uuid PRIMARY KEY, business_id uuid NOT NULL REFERENCES public.businesses(id));
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners can view their leads" ON public.leads FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id=leads.business_id AND b.owner_user_id=auth.uid()));
CREATE POLICY "Owners can create their leads" ON public.leads FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id=leads.business_id AND b.owner_user_id=auth.uid()));
CREATE POLICY "Owners can update their leads" ON public.leads FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id=leads.business_id AND b.owner_user_id=auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id=leads.business_id AND b.owner_user_id=auth.uid()));
CREATE POLICY "Owners can delete their leads" ON public.leads FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id=leads.business_id AND b.owner_user_id=auth.uid()));
