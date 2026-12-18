-- Keep Agent Factory run events immutable for API roles, including service_role.
-- Foreign-key cascades remain available for parent run/business deletion.
revoke update, delete on public.urbanleads_ai_agent_run_events from service_role;
