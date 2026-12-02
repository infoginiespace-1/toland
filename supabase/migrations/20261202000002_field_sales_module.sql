-- ==============================================================================
-- TOLAND FIELD SALES & MARKET BEAT HUB — MIGRATION
-- Tables: field_visits, field_collections, field_sample_kits, field_expenses
-- RBAC: Adds 'field_sales' role + RLS policies + Realtime publication
-- ==============================================================================

-- 1. Expand role constraints & is_admin() helper for Field Sales Rep role
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check
  check (role in ('customer', 'staff', 'erp_manager', 'sales_crm', 'marketing', 'field_sales', 'admin'));

alter table public.admin_allowlist drop constraint if exists admin_allowlist_role_check;
alter table public.admin_allowlist
  add constraint admin_allowlist_role_check
  check (role in ('staff', 'erp_manager', 'sales_crm', 'marketing', 'field_sales', 'admin'));

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (auth.jwt() -> 'app_metadata' ->> 'role') in ('admin', 'erp_manager', 'sales_crm', 'marketing', 'field_sales', 'staff')
    or right(regexp_replace(coalesce(auth.jwt() ->> 'phone', auth.jwt() -> 'user_metadata' ->> 'phone', ''), '\D', '', 'g'), 10) = '8797186001'
    or lower(coalesce(auth.jwt() ->> 'email', '')) = '8797186001@phone.toland.in',
    false
  );
$$;

-- 2. Field Shop Visits & Beat Check-Ins
create table if not exists public.field_visits (
  id uuid primary key default gen_random_uuid(),
  visit_no text not null unique,
  rep_id uuid references public.profiles(id) on delete set null,
  rep_name text not null,
  rep_phone text,
  beat_city text not null,
  market_area text,
  shop_name text not null,
  owner_name text,
  shop_phone text not null,
  outcome text not null default 'interested'
    check (outcome in ('interested', 'sample_shown', 'order_booked', 'payment_collected', 'follow_up', 'not_interested', 'shop_closed')),
  sample_pcs_carried integer not null default 0,
  sample_pcs_left integer not null default 0,
  gps_lat numeric,
  gps_lng numeric,
  gps_accuracy numeric,
  photo_url text,
  lead_id uuid references public.leads(id) on delete set null,
  wholesale_order_id uuid references public.erp_wholesale_orders(id) on delete set null,
  next_followup_at timestamptz,
  notes text,
  visited_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_field_visits_rep_id on public.field_visits(rep_id);
create index if not exists idx_field_visits_created_at on public.field_visits(created_at desc);
create index if not exists idx_field_visits_city on public.field_visits(beat_city);

-- 3. Field Payment Vasooli & Verification Queue
create table if not exists public.field_collections (
  id uuid primary key default gen_random_uuid(),
  receipt_no text not null unique,
  rep_id uuid references public.profiles(id) on delete set null,
  rep_name text not null,
  rep_phone text,
  shop_name text not null,
  shop_phone text,
  wholesale_order_id uuid references public.erp_wholesale_orders(id) on delete set null,
  visit_id uuid references public.field_visits(id) on delete set null,
  amount numeric not null check (amount > 0),
  payment_mode text not null default 'upi'
    check (payment_mode in ('cash', 'upi', 'bank_transfer', 'cheque')),
  reference_no text,
  status text not null default 'pending_verification'
    check (status in ('pending_verification', 'verified', 'rejected')),
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  notes text,
  collected_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_field_collections_rep_id on public.field_collections(rep_id);
create index if not exists idx_field_collections_status on public.field_collections(status);
create index if not exists idx_field_collections_created_at on public.field_collections(created_at desc);

-- 4. Sample Kit / Gaddi Issuance & Return Accountability
create table if not exists public.field_sample_kits (
  id uuid primary key default gen_random_uuid(),
  kit_no text not null unique,
  rep_id uuid references public.profiles(id) on delete set null,
  rep_name text not null,
  rep_phone text,
  product_names text not null,
  issued_qty integer not null default 0 check (issued_qty >= 0),
  returned_qty integer not null default 0 check (returned_qty >= 0),
  left_with_shops_qty integer not null default 0 check (left_with_shops_qty >= 0),
  status text not null default 'issued'
    check (status in ('issued', 'partial_returned', 'returned', 'closed')),
  issued_at timestamptz not null default now(),
  returned_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_field_sample_kits_rep_id on public.field_sample_kits(rep_id);
create index if not exists idx_field_sample_kits_created_at on public.field_sample_kits(created_at desc);

-- 5. Field TA/DA & Market Travel Expense Claims
create table if not exists public.field_expenses (
  id uuid primary key default gen_random_uuid(),
  claim_no text not null unique,
  rep_id uuid references public.profiles(id) on delete set null,
  rep_name text not null,
  rep_phone text,
  expense_type text not null default 'travel'
    check (expense_type in ('travel', 'fuel', 'lodging', 'food', 'sample_courier', 'other')),
  beat_city text,
  amount numeric not null check (amount > 0),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'paid')),
  approved_by uuid references public.profiles(id) on delete set null,
  notes text,
  expense_date date not null default current_date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_field_expenses_rep_id on public.field_expenses(rep_id);
create index if not exists idx_field_expenses_status on public.field_expenses(status);
create index if not exists idx_field_expenses_created_at on public.field_expenses(created_at desc);

-- 6. RLS Policies (Team Roles & Service Role)
alter table public.field_visits enable row level security;
alter table public.field_collections enable row level security;
alter table public.field_sample_kits enable row level security;
alter table public.field_expenses enable row level security;

drop policy if exists "Team manages field visits" on public.field_visits;
create policy "Team manages field visits"
  on public.field_visits for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Team manages field collections" on public.field_collections;
create policy "Team manages field collections"
  on public.field_collections for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Team manages field sample kits" on public.field_sample_kits;
create policy "Team manages field sample kits"
  on public.field_sample_kits for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Team manages field expenses" on public.field_expenses;
create policy "Team manages field expenses"
  on public.field_expenses for all
  using (public.is_admin())
  with check (public.is_admin());

-- 7. Enable Supabase Realtime live updates for all Field Sales tables
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.field_visits;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.field_collections;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.field_sample_kits;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.field_expenses;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
