# UrbanLeads worker persistence diagnostics — Dec 17

## Problem
The discovery worker awaited several Supabase status writes but ignored their returned
`error` values. A failed run-completion or failure-mark update could therefore be
invisible in the worker response; a failed job retry/finalization write could leave
a job in a running state until stale-job recovery is available.

## Change
- Add a pure, allow-listed persistence diagnostic policy.
- Check the run completion write; route a failure through the existing exception path.
- In the exception path, capture failures while marking the run failed and scheduling
  the job retry.
- Return only stage, sanitized database code, and bounded HTTP status. Never return
  raw database error messages, user values, credentials, or source content.
- Report a top-level count of persistence write failures in the worker response.

## Safety
- Does not alter buyer qualification, freshness, location, scoring, CRM, consent,
  contact verification, or outreach behavior.
- Does not create leads or retry provider searches itself.
- Does not change database schema or production data.
- PR remains draft and must be reviewed before merge/deploy.
