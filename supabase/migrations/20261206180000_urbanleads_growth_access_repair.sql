-- Restore least-privilege access for the Growth Advisor dashboard and worker.
-- Existing owner-scoped RLS policies remain the row-level security boundary.
GRANT SELECT ON TABLE
  public.leadpilot_growth_opportunities,
  public.leadpilot_growth_experiments
TO authenticated;

GRANT SELECT, INSERT ON TABLE
  public.leadpilot_growth_experiments
TO service_role;
