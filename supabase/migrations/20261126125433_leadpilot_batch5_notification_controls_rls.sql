-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126125433
-- Original migration name: leadpilot_batch5_notification_controls_rls

drop policy if exists "Owner deletes leadpilot notifications" on public.leadpilot_notifications;
create policy "Owner deletes leadpilot notifications" on public.leadpilot_notifications for delete to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=auth.uid()));

