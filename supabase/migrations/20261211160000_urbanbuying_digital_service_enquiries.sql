-- Digital marketing service enquiry inbox for the existing UrbanBuying workspace.
-- Branch migration only: do not apply to production without explicit approval.

create table if not exists public.urbanbuying_service_enquiries (
  id uuid primary key default gen_random_uuid(),
  requester_user_id uuid not null references auth.users(id) on delete cascade,
  business_id uuid references public.businesses(id) on delete set null,
  business_name text not null check (char_length(business_name) between 1 and 120),
  service text not null check (service in (
    'Website Development',
    'Facebook Ads',
    'Instagram Ads',
    'Google Ads',
    'Branding',
    'Multiple services'
  )),
  target_location text check (target_location is null or char_length(target_location) <= 120),
  indicative_budget text check (indicative_budget is null or indicative_budget in (
    'Under ₹5,000',
    '₹5,000–₹15,000',
    '₹15,000–₹30,000',
    '₹30,000+'
  )),
  goal text check (goal is null or char_length(goal) <= 1000),
  status text not null default 'submitted' check (status in ('submitted','reviewing','contacted','in_progress','completed','closed')),
  created_at timestamptz not null default now()
);

create table if not exists public.urbanbuying_service_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.urbanbuying_service_admins enable row level security;
revoke all on public.urbanbuying_service_admins from public, anon, authenticated;
grant all on public.urbanbuying_service_admins to service_role;

create index if not exists urbanbuying_service_enquiries_owner_created_idx
  on public.urbanbuying_service_enquiries (requester_user_id, created_at desc);

alter table public.urbanbuying_service_enquiries enable row level security;

revoke all on public.urbanbuying_service_enquiries from public, anon;
revoke all on public.urbanbuying_service_enquiries from authenticated;
grant select, insert on public.urbanbuying_service_enquiries to authenticated;
grant all on public.urbanbuying_service_enquiries to service_role;

drop policy if exists "Users can submit own UrbanBuying service enquiries" on public.urbanbuying_service_enquiries;
create policy "Users can submit own UrbanBuying service enquiries"
  on public.urbanbuying_service_enquiries
  for insert to authenticated
  with check (
    requester_user_id = (select auth.uid())
    and (
      business_id is null
      or exists (
        select 1 from public.businesses b
        where b.id = urbanbuying_service_enquiries.business_id
          and b.owner_user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "Users can view own UrbanBuying service enquiries" on public.urbanbuying_service_enquiries;
create policy "Users can view own UrbanBuying service enquiries"
  on public.urbanbuying_service_enquiries
  for select to authenticated
  using (requester_user_id = (select auth.uid()));
