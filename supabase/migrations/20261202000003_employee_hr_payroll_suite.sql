-- ==============================================================================
-- TOLAND UNIFIED EMPLOYEE DIRECTORY, ATTENDANCE, LEAVES & MONTHLY PAYROLL SUITE
-- Tables: erp_employees, erp_employee_attendance, erp_leave_requests,
--         erp_employee_advances, erp_salary_slips
-- ==============================================================================

-- 1. Unified Employees Directory (Monthly Staff + Daily Wage + Field Reps + Karigars)
create table if not exists public.erp_employees (
  id uuid primary key default gen_random_uuid(),
  emp_code text not null unique,
  name text not null,
  phone text,
  designation text not null default 'Factory Staff',
  department text not null default 'stitching'
    check (department in ('management', 'accounts', 'sales_field', 'warehouse_dispatch', 'qc', 'cutting', 'stitching', 'washing', 'embroidery', 'finishing', 'packing')),
  employment_type text not null default 'monthly_salary'
    check (employment_type in ('monthly_salary', 'daily_wage', 'piece_rate')),
  monthly_salary numeric(12, 2) not null default 0 check (monthly_salary >= 0),
  daily_wage numeric(10, 2) not null default 0 check (daily_wage >= 0),
  rate_per_piece numeric(10, 2) not null default 0 check (rate_per_piece >= 0),
  overtime_rate_hr numeric(10, 2) not null default 0 check (overtime_rate_hr >= 0),
  commission_pct numeric(5, 2) not null default 0 check (commission_pct >= 0),
  bank_account_no text,
  ifsc_code text,
  upi_id text,
  aadhaar_last4 text,
  pan_no text,
  emergency_contact text,
  joining_date date not null default current_date,
  shift_name text not null default 'Day Shift (9 AM - 6 PM)',
  profile_id uuid references public.profiles(id) on delete set null,
  karigar_id uuid references public.erp_karigars(id) on delete set null,
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_erp_employees_profile_id on public.erp_employees(profile_id);
create index if not exists idx_erp_employees_karigar_id on public.erp_employees(karigar_id);
create index if not exists idx_erp_employees_dept on public.erp_employees(department);

-- 2. Unified Daily Bulk & Self Punch Attendance
create table if not exists public.erp_employee_attendance (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.erp_employees(id) on delete cascade,
  date date not null,
  status text not null default 'present'
    check (status in ('present', 'half_day', 'absent', 'paid_leave', 'week_off')),
  overtime_hours numeric(5, 2) not null default 0 check (overtime_hours >= 0),
  check_in_at timestamptz,
  check_out_at timestamptz,
  gps_lat numeric,
  gps_lng numeric,
  source text not null default 'admin_bulk'
    check (source in ('admin_bulk', 'self_punch', 'field_visit')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (employee_id, date)
);

create index if not exists idx_erp_emp_att_date on public.erp_employee_attendance(date desc);
create index if not exists idx_erp_emp_att_emp on public.erp_employee_attendance(employee_id, date desc);

-- 3. Leave Requests & Approval Queue
create table if not exists public.erp_leave_requests (
  id uuid primary key default gen_random_uuid(),
  request_no text not null unique,
  employee_id uuid not null references public.erp_employees(id) on delete cascade,
  leave_type text not null default 'casual'
    check (leave_type in ('casual', 'sick', 'earned', 'unpaid', 'emergency')),
  start_date date not null,
  end_date date not null,
  total_days integer not null default 1 check (total_days > 0),
  reason text not null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_erp_leave_status on public.erp_leave_requests(status, created_at desc);

-- 4. Universal Employee Advance & Kharch Khata
create table if not exists public.erp_employee_advances (
  id uuid primary key default gen_random_uuid(),
  entry_no text not null unique,
  employee_id uuid not null references public.erp_employees(id) on delete cascade,
  entry_date date not null default current_date,
  entry_type text not null default 'advance_given'
    check (entry_type in ('advance_given', 'salary_deduction', 'cash_returned')),
  amount numeric(12, 2) not null check (amount > 0),
  payment_mode text not null default 'cash'
    check (payment_mode in ('cash', 'upi', 'bank_transfer', 'payroll_deduction')),
  salary_slip_id uuid,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_erp_emp_adv_emp on public.erp_employee_advances(employee_id, entry_date desc);

-- 5. Monthly Salary & Commission Payroll Slips
create table if not exists public.erp_salary_slips (
  id uuid primary key default gen_random_uuid(),
  slip_no text not null unique,
  employee_id uuid not null references public.erp_employees(id) on delete cascade,
  salary_month text not null,
  days_in_month integer not null default 30,
  present_days numeric(5, 2) not null default 0,
  half_days numeric(5, 2) not null default 0,
  paid_leave_days numeric(5, 2) not null default 0,
  absent_days numeric(5, 2) not null default 0,
  overtime_hours numeric(6, 2) not null default 0,
  base_salary_rate numeric(12, 2) not null default 0,
  earned_base numeric(12, 2) not null default 0,
  overtime_pay numeric(12, 2) not null default 0,
  commission_amount numeric(12, 2) not null default 0,
  bonus_amount numeric(12, 2) not null default 0,
  gross_salary numeric(12, 2) not null default 0,
  advance_deducted numeric(12, 2) not null default 0,
  other_deductions numeric(12, 2) not null default 0,
  net_payable numeric(12, 2) not null default 0,
  payment_status text not null default 'pending'
    check (payment_status in ('pending', 'paid')),
  payment_mode text,
  paid_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (employee_id, salary_month)
);

create index if not exists idx_erp_salary_month on public.erp_salary_slips(salary_month desc, payment_status);

-- 6. Sync existing erp_karigars into erp_employees (if not linked yet)
insert into public.erp_employees (
  emp_code,
  name,
  phone,
  designation,
  department,
  employment_type,
  rate_per_piece,
  karigar_id,
  profile_id,
  is_active
)
select
  'TLD-KRG-' || lpad(row_number() over (order by k.created_at, k.id)::text, 3, '0'),
  k.name,
  k.phone,
  initcap(k.department) || ' Karigar',
  case
    when k.department in ('cutting', 'stitching', 'washing', 'embroidery', 'finishing', 'packing') then k.department
    else 'stitching'
  end,
  'piece_rate',
  coalesce(k.rate_per_piece, 0),
  k.id,
  (
    select p.id from public.profiles p
    where k.phone is not null and length(regexp_replace(k.phone, '\D', '', 'g')) >= 10
      and right(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g'), 10) = right(regexp_replace(k.phone, '\D', '', 'g'), 10)
    limit 1
  ),
  coalesce(k.is_active, true)
from public.erp_karigars k
where not exists (
  select 1 from public.erp_employees e where e.karigar_id = k.id
);

-- 7. RLS Policies
alter table public.erp_employees enable row level security;
alter table public.erp_employee_attendance enable row level security;
alter table public.erp_leave_requests enable row level security;
alter table public.erp_employee_advances enable row level security;
alter table public.erp_salary_slips enable row level security;

drop policy if exists "Team manages erp employees" on public.erp_employees;
create policy "Team manages erp employees"
  on public.erp_employees for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Team manages erp employee attendance" on public.erp_employee_attendance;
create policy "Team manages erp employee attendance"
  on public.erp_employee_attendance for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Team manages erp leave requests" on public.erp_leave_requests;
create policy "Team manages erp leave requests"
  on public.erp_leave_requests for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Team manages erp employee advances" on public.erp_employee_advances;
create policy "Team manages erp employee advances"
  on public.erp_employee_advances for all
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Team manages erp salary slips" on public.erp_salary_slips;
create policy "Team manages erp salary slips"
  on public.erp_salary_slips for all
  using (public.is_admin())
  with check (public.is_admin());

-- 8. Enable Supabase Realtime live updates
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin alter publication supabase_realtime add table public.erp_employees; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.erp_employee_attendance; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.erp_leave_requests; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.erp_employee_advances; exception when duplicate_object then null; end;
    begin alter publication supabase_realtime add table public.erp_salary_slips; exception when duplicate_object then null; end;
  end if;
end $$;
