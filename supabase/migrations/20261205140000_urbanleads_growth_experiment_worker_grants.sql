-- The dashboard reads these owner-scoped growth records. The scheduled worker
-- reads/creates experiment drafts. Keep existing RLS policies unchanged.
GRANT SELECT ON TABLE
  public.leadpilot_growth_opportunities,
  public.leadpilot_growth_experiments
TO authenticated;

GRANT SELECT, INSERT ON TABLE
  public.leadpilot_growth_experiments
TO service_role;
