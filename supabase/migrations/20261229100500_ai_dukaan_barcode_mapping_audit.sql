-- AI Dukaan Manager: auditable owner-managed barcode mappings.
-- Branch-only migration. Never apply to production without explicit approval.
begin;

alter table public.duk_product_barcodes
  add column if not exists created_by uuid references auth.users(id) on delete set null,
  add column if not exists updated_by uuid references auth.users(id) on delete set null,
  add column if not exists updated_at timestamptz not null default now();

alter table public.duk_product_barcodes
  add column if not exists barcode_normalized text
  generated always as (lower(trim(barcode))) stored;

-- Fail safely instead of silently choosing a winner if historical codes collide
-- after whitespace/case normalization.
do $block$
begin
  if exists (
    select 1
    from public.duk_product_barcodes
    group by business_id, lower(trim(barcode))
    having count(*) > 1
  ) then
    raise exception 'Existing barcode mappings collide after trim/lower normalization; resolve duplicates before applying this migration';
  end if;
end;
$block$;

create unique index if not exists duk_product_barcodes_business_normalized_uq
  on public.duk_product_barcodes (business_id, lower(trim(barcode)));

-- Canonicalize legacy whitespace only after collision detection and before enforcing the check.
update public.duk_product_barcodes set barcode = trim(barcode)
where barcode <> trim(barcode);

alter table public.duk_product_barcodes
  add constraint duk_product_barcodes_trimmed_code_check
  check (barcode = trim(barcode) and barcode !~ '[[:cntrl:]]');

create table if not exists public.duk_product_barcode_audit (
  id bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  barcode_id uuid not null,
  action text not null check (action in ('insert','update','delete')),
  actor_user_id uuid references auth.users(id) on delete set null,
  old_mapping jsonb,
  new_mapping jsonb,
  occurred_at timestamptz not null default now()
);

create index if not exists duk_product_barcode_audit_business_time_idx
  on public.duk_product_barcode_audit (business_id, occurred_at desc);

alter table public.duk_product_barcode_audit enable row level security;
drop policy if exists duk_product_barcode_audit_owner_select on public.duk_product_barcode_audit;
create policy duk_product_barcode_audit_owner_select
  on public.duk_product_barcode_audit
  for select to authenticated
  using (exists (
    select 1 from public.businesses b
    where b.id = duk_product_barcode_audit.business_id
      and b.owner_user_id = (select auth.uid())
  ));

revoke all on public.duk_product_barcode_audit from public, anon, authenticated;
grant select on public.duk_product_barcode_audit to authenticated;
grant all on public.duk_product_barcode_audit to service_role;

create or replace function public.duk_audit_product_barcode_mapping()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth
as $function$
declare
  v_business_id uuid;
  v_barcode_id uuid;
begin
  if tg_op = 'DELETE' then
    v_business_id := old.business_id;
    v_barcode_id := old.id;
    insert into public.duk_product_barcode_audit(
      business_id, barcode_id, action, actor_user_id, old_mapping
    ) values (
      v_business_id, v_barcode_id, 'delete', auth.uid(), to_jsonb(old)
    );
    return old;
  elsif tg_op = 'UPDATE' then
    if new.business_id is distinct from old.business_id then
      raise exception 'Barcode mappings cannot be moved between businesses'
        using errcode = '42501';
    end if;
    new.barcode := trim(new.barcode);
    new.created_by := old.created_by;
    new.updated_at := now();
    new.updated_by := auth.uid();
    insert into public.duk_product_barcode_audit(
      business_id, barcode_id, action, actor_user_id, old_mapping, new_mapping
    ) values (
      new.business_id, new.id, 'update', auth.uid(), to_jsonb(old), to_jsonb(new)
    );
    return new;
  else
    new.barcode := trim(new.barcode);
    new.created_by := auth.uid();
    new.updated_by := auth.uid();
    new.updated_at := now();
    insert into public.duk_product_barcode_audit(
      business_id, barcode_id, action, actor_user_id, new_mapping
    ) values (
      new.business_id, new.id, 'insert', auth.uid(), to_jsonb(new)
    );
    return new;
  end if;
end;
$function$;

drop trigger if exists duk_product_barcode_audit_trigger on public.duk_product_barcodes;
create trigger duk_product_barcode_audit_trigger
before insert or update or delete on public.duk_product_barcodes
for each row execute function public.duk_audit_product_barcode_mapping();

create or replace function public.duk_reject_barcode_audit_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  -- Permit parent-business ON DELETE CASCADE cleanup; direct audit edits remain forbidden.
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then
    return old;
  end if;
  raise exception 'Barcode audit history is immutable'
    using errcode = '55000';
end;
$function$;

drop trigger if exists duk_product_barcode_audit_immutable on public.duk_product_barcode_audit;
create trigger duk_product_barcode_audit_immutable
before update or delete on public.duk_product_barcode_audit
for each row execute function public.duk_reject_barcode_audit_mutation();

revoke all on function public.duk_audit_product_barcode_mapping() from public, anon, authenticated;
revoke all on function public.duk_reject_barcode_audit_mutation() from public, anon, authenticated;

commit;
