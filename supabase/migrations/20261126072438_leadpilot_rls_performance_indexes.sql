-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126072438
-- Original migration name: leadpilot_rls_performance_indexes

CREATE INDEX IF NOT EXISTS businesses_owner_idx ON public.businesses(owner_user_id);

DROP POLICY IF EXISTS "Owners can view businesses" ON public.businesses;
CREATE POLICY "Owners can view businesses" ON public.businesses FOR SELECT TO authenticated USING (owner_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Owners can create businesses" ON public.businesses;
CREATE POLICY "Owners can create businesses" ON public.businesses FOR INSERT TO authenticated WITH CHECK (owner_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Owners can update businesses" ON public.businesses;
CREATE POLICY "Owners can update businesses" ON public.businesses FOR UPDATE TO authenticated USING (owner_user_id = (SELECT auth.uid())) WITH CHECK (owner_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Owners can delete businesses" ON public.businesses;
CREATE POLICY "Owners can delete businesses" ON public.businesses FOR DELETE TO authenticated USING (owner_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Owners can view their leads" ON public.leads;
CREATE POLICY "Owners can view their leads" ON public.leads FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = leads.business_id AND b.owner_user_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "Owners can create their leads" ON public.leads;
CREATE POLICY "Owners can create their leads" ON public.leads FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = leads.business_id AND b.owner_user_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "Owners can update their leads" ON public.leads;
CREATE POLICY "Owners can update their leads" ON public.leads FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = leads.business_id AND b.owner_user_id = (SELECT auth.uid()))) WITH CHECK (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = leads.business_id AND b.owner_user_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "Owners can delete their leads" ON public.leads;
CREATE POLICY "Owners can delete their leads" ON public.leads FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = leads.business_id AND b.owner_user_id = (SELECT auth.uid())));
