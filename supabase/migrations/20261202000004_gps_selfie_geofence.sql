-- ==============================================================================
-- TOLAND HR & FIELD SALES: GPS + LIVE SELFIE + FACTORY GEOFENCE ATTENDANCE
-- ==============================================================================

-- 1. Per-employee attendance enforcement policy
alter table public.erp_employees
  add column if not exists attendance_mode text not null default 'standard';

alter table public.erp_employees drop constraint if exists erp_employees_attendance_mode_check;
alter table public.erp_employees
  add constraint erp_employees_attendance_mode_check
  check (attendance_mode in ('standard', 'gps_selfie_required', 'geofence_required'));

-- Recommended defaults: Field Sales & Salaried/Daily Staff -> gps_selfie_required; Piece-Rate -> standard
update public.erp_employees
set attendance_mode = case
  when department = 'sales_field' or employment_type <> 'piece_rate' then 'gps_selfie_required'
  else 'standard'
end
where attendance_mode = 'standard'
  and (department = 'sales_field' or employment_type <> 'piece_rate');

-- 2. Selfie paths, GPS accuracy, distance & geofence status on attendance
alter table public.erp_employee_attendance
  add column if not exists check_in_selfie_path text,
  add column if not exists check_out_selfie_path text,
  add column if not exists gps_accuracy numeric,
  add column if not exists distance_meters integer,
  add column if not exists geofence_status text not null default 'no_gps',
  add column if not exists kiosk_by_profile_id uuid references public.profiles(id) on delete set null;

alter table public.erp_employee_attendance drop constraint if exists erp_emp_att_geofence_status_check;
alter table public.erp_employee_attendance
  add constraint erp_emp_att_geofence_status_check
  check (geofence_status in ('inside_factory', 'outside_factory', 'field_duty', 'no_gps'));

alter table public.erp_employee_attendance drop constraint if exists erp_employee_attendance_source_check;
alter table public.erp_employee_attendance
  add constraint erp_employee_attendance_source_check
  check (source in ('admin_bulk', 'self_punch', 'field_visit', 'kiosk_supervisor'));

-- 3. Factory Gate Geofence Settings table
create table if not exists public.erp_hr_settings (
  id text primary key default 'default',
  factory_name text not null default 'TOLAND Nalanda Apparel Unit',
  factory_lat numeric default 25.1982,
  factory_lng numeric default 85.5236,
  geofence_radius_meters integer not null default 300 check (geofence_radius_meters >= 50),
  updated_at timestamptz not null default now()
);

insert into public.erp_hr_settings (id, factory_name, factory_lat, factory_lng, geofence_radius_meters)
values ('default', 'TOLAND Nalanda Apparel Unit', 25.1982, 85.5236, 300)
on conflict (id) do nothing;

alter table public.erp_hr_settings enable row level security;

drop policy if exists "Team manages erp hr settings" on public.erp_hr_settings;
create policy "Team manages erp hr settings"
  on public.erp_hr_settings for all
  using (public.is_admin())
  with check (public.is_admin());

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.erp_hr_settings; exception when duplicate_object then null; end;
  end if;
end $$;
