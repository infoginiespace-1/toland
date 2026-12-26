-- Add unit (Bihar / Ahmedabad) and company (Toland Pvt Ltd / Tooland Textile) columns
alter table public.products
  add column if not exists unit text default 'Bihar',
  add column if not exists company text default 'Toland Pvt Ltd';

alter table public.production_orders
  add column if not exists unit text default 'Bihar',
  add column if not exists company text default 'Toland Pvt Ltd';

alter table public.erp_expenses
  add column if not exists unit text default 'Bihar',
  add column if not exists company text default 'Toland Pvt Ltd';

alter table public.erp_karigars
  add column if not exists unit text default 'Bihar',
  add column if not exists company text default 'Toland Pvt Ltd';

-- Marketplace SKU Master mapping table (EC Accounts + EC SKU Master)
create table if not exists public.erp_ec_sku_mappings (
  id uuid primary key default gen_random_uuid(),
  account_code text not null,
  platform text not null,
  platform_sku text not null,
  asin_fsn text,
  lot_no text,
  color text,
  size text,
  selling_price numeric(12, 2) default 0,
  listing_status text default 'Live',
  remarks text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_code, platform_sku)
);

alter table public.erp_ec_sku_mappings enable row level security;
drop policy if exists "Team manages erp ec sku mappings" on public.erp_ec_sku_mappings;
create policy "Team manages erp ec sku mappings"
  on public.erp_ec_sku_mappings for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');

-- Operation Rate Master table (Rate Master sheet)
create table if not exists public.erp_operation_rates (
  id uuid primary key default gen_random_uuid(),
  operation_name text not null unique,
  rate_per_piece numeric(10, 2) not null default 0,
  remarks text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.erp_operation_rates enable row level security;
drop policy if exists "Team manages erp operation rates" on public.erp_operation_rates;
create policy "Team manages erp operation rates"
  on public.erp_operation_rates for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');
