-- The scheduled discovery worker creates owner-review growth experiment drafts.
-- Keep the existing owner-scoped RLS policies unchanged; service_role bypasses RLS
-- but still needs table privileges for its SELECT/INSERT operations.
GRANT SELECT, INSERT ON TABLE public.leadpilot_growth_experiments TO service_role;
