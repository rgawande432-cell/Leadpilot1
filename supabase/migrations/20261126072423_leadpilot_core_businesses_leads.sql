-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126072423
-- Original migration name: leadpilot_core_businesses_leads

CREATE TABLE IF NOT EXISTS public.businesses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    business_type TEXT,
    niche TEXT,
    description TEXT,
    location TEXT,
    audience TEXT,
    website TEXT,
    phone TEXT,
    email TEXT,
    services TEXT[] NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS public.leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    message TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'Website',
    status TEXT NOT NULL DEFAULT 'New'
      CHECK (status IN ('New','Qualified','Follow-up','Contacted','Won','Lost')),
    score INTEGER NOT NULL DEFAULT 0 CHECK (score BETWEEN 0 AND 100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT leads_contact_required CHECK (
      NULLIF(BTRIM(COALESCE(phone,'')), '') IS NOT NULL
      OR NULLIF(BTRIM(COALESCE(email,'')), '') IS NOT NULL
    )
  );

  CREATE INDEX IF NOT EXISTS leads_business_created_idx
    ON public.leads (business_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS leads_business_status_idx
    ON public.leads (business_id, status);

  ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;

  DROP POLICY IF EXISTS "Owners can view businesses" ON public.businesses;
  CREATE POLICY "Owners can view businesses"
    ON public.businesses FOR SELECT TO authenticated
    USING (owner_user_id = auth.uid());

  DROP POLICY IF EXISTS "Owners can create businesses" ON public.businesses;
  CREATE POLICY "Owners can create businesses"
    ON public.businesses FOR INSERT TO authenticated
    WITH CHECK (owner_user_id = auth.uid());

  DROP POLICY IF EXISTS "Owners can update businesses" ON public.businesses;
  CREATE POLICY "Owners can update businesses"
    ON public.businesses FOR UPDATE TO authenticated
    USING (owner_user_id = auth.uid())
    WITH CHECK (owner_user_id = auth.uid());

  DROP POLICY IF EXISTS "Owners can delete businesses" ON public.businesses;
  CREATE POLICY "Owners can delete businesses"
    ON public.businesses FOR DELETE TO authenticated
    USING (owner_user_id = auth.uid());

  DROP POLICY IF EXISTS "Owners can view their leads" ON public.leads;
  CREATE POLICY "Owners can view their leads"
    ON public.leads FOR SELECT TO authenticated
    USING (EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = leads.business_id AND b.owner_user_id = auth.uid()
    ));

  DROP POLICY IF EXISTS "Owners can create their leads" ON public.leads;
  CREATE POLICY "Owners can create their leads"
    ON public.leads FOR INSERT TO authenticated
    WITH CHECK (EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = leads.business_id AND b.owner_user_id = auth.uid()
    ));

  DROP POLICY IF EXISTS "Owners can update their leads" ON public.leads;
  CREATE POLICY "Owners can update their leads"
    ON public.leads FOR UPDATE TO authenticated
    USING (EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = leads.business_id AND b.owner_user_id = auth.uid()
    ))
    WITH CHECK (EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = leads.business_id AND b.owner_user_id = auth.uid()
    ));

  DROP POLICY IF EXISTS "Owners can delete their leads" ON public.leads;
  CREATE POLICY "Owners can delete their leads"
    ON public.leads FOR DELETE TO authenticated
    USING (EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = leads.business_id AND b.owner_user_id = auth.uid()
    ));
