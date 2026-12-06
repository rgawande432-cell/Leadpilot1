-- Recovered verbatim from production supabase_migrations.schema_migrations.
-- Recovery only: do not replay against production without explicit review.
-- Original version: 20261126123654
-- Original migration name: leadpilot_in_app_notifications_for_new_enquiries

create table if not exists public.leadpilot_notifications (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 lead_id uuid references public.leads(id) on delete set null,
 notification_type text not null default 'new_enquiry',
 title text not null,
 message text not null,
 read_at timestamptz,
 created_at timestamptz not null default now()
);
create index if not exists leadpilot_notifications_business_created_idx on public.leadpilot_notifications(business_id,created_at desc);
alter table public.leadpilot_notifications enable row level security;
drop policy if exists "Owner reads leadpilot notifications" on public.leadpilot_notifications;
create policy "Owner reads leadpilot notifications" on public.leadpilot_notifications for select to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=auth.uid()));
drop policy if exists "Owner updates leadpilot notifications" on public.leadpilot_notifications;
create policy "Owner updates leadpilot notifications" on public.leadpilot_notifications for update to authenticated using (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=auth.uid())) with check (exists(select 1 from public.businesses b where b.id=business_id and b.owner_user_id=auth.uid()));
create or replace function public.notify_business_new_lead()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 insert into public.leadpilot_notifications(business_id,lead_id,notification_type,title,message)
 values(new.business_id,new.id,'new_enquiry','New customer enquiry',left(coalesce(new.name,'Customer')||' submitted an enquiry: '||coalesce(new.message,''),500));
 return new;
end $$;
drop trigger if exists leadpilot_new_lead_notification on public.leads;
create trigger leadpilot_new_lead_notification after insert on public.leads for each row execute function public.notify_business_new_lead();

