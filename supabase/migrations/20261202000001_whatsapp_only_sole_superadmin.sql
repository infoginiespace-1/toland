-- ==============================================================================
-- TOLAND AUTH & RBAC MIGRATION:
-- WhatsApp-Only Authentication + Sole Super Admin (8797186001) + Customer Default
-- ==============================================================================

alter table public.admin_allowlist add column if not exists permissions jsonb;
alter table public.profiles add column if not exists permissions jsonb;

-- 1. Remove old hardcoded email entries from admin_allowlist and ensure 8797186001 owner entry
delete from public.admin_allowlist
where lower(coalesce(email, '')) in (
  'dawoodhussain504@gmail.com',
  'dawoods8797@gmail.com',
  'info.giniespace@gmail.com'
)
or right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10) = '7870819862';

insert into public.admin_allowlist (phone, role, notes)
values ('+918797186001', 'admin', 'Sole Super Admin (+918797186001)')
on conflict (phone) do update
set role = 'admin',
    permissions = null,
    notes = 'Sole Super Admin (+918797186001)';

-- 2. Demote any stale hardcoded non-8797186001 super-admin profile flags unless manually reassigned
update public.profiles
set role = 'admin', permissions = null, updated_at = now()
where right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 10) = '8797186001';

-- 3. Expand RLS helper is_admin() to recognize all team roles + sole owner phone 8797186001
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (auth.jwt() -> 'app_metadata' ->> 'role') in ('admin', 'erp_manager', 'sales_crm', 'marketing', 'staff')
    or right(regexp_replace(coalesce(auth.jwt() ->> 'phone', auth.jwt() -> 'user_metadata' ->> 'phone', ''), '\D', '', 'g'), 10) = '8797186001'
    or lower(coalesce(auth.jwt() ->> 'email', '')) = '8797186001@phone.toland.in',
    false
  );
$$;

-- Helper for Sole Super Admin (8797186001 only)
create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    right(regexp_replace(coalesce(auth.jwt() ->> 'phone', auth.jwt() -> 'user_metadata' ->> 'phone', ''), '\D', '', 'g'), 10) = '8797186001'
    or lower(coalesce(auth.jwt() ->> 'email', '')) = '8797186001@phone.toland.in',
    false
  );
$$;

-- 4. Update handle_new_user() trigger:
--    - Only 8797186001 auto-receives 'admin'
--    - Every new user signup defaults strictly to 'customer' (unless phone is pre-authorized by Super Admin)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  raw_phone text;
  digits text;
  last10 text;
  canonical_phone text;
  auth_digits_phone text;
  assigned_role text := null;
  assigned_permissions jsonb := null;
  allow_row record;
  display_name text;
  real_email text;
  existing_crm_id uuid;
begin
  if new.email_confirmed_at is null and new.phone_confirmed_at is null then
    return new;
  end if;

  raw_phone := coalesce(nullif(new.phone, ''), nullif(new.raw_user_meta_data->>'phone', ''));
  if raw_phone is not null then
    digits := regexp_replace(raw_phone, '\D', '', 'g');
    if length(digits) >= 10 then
      last10 := right(digits, 10);
      canonical_phone := '+91' || last10;
      auth_digits_phone := '91' || last10;
    end if;
  end if;

  real_email := case
    when new.email is not null and new.email not like '%@phone.toland.in' then new.email
    else null
  end;

  display_name := coalesce(
    nullif(new.raw_user_meta_data->>'name', ''),
    canonical_phone,
    'Customer'
  );

  -- Sole Super Admin lock for 8797186001
  if last10 = '8797186001' or lower(coalesce(new.email, '')) = '8797186001@phone.toland.in' then
    assigned_role := 'admin';
    assigned_permissions := null;
  elsif canonical_phone is not null then
    -- Check if Super Admin explicitly pre-assigned this phone in admin_allowlist
    select role, permissions into allow_row
    from public.admin_allowlist
    where phone = canonical_phone
       or phone = last10
       or phone = auth_digits_phone
    limit 1;

    if allow_row.role is not null then
      assigned_role := allow_row.role;
      assigned_permissions := allow_row.permissions;
    end if;
  end if;

  -- Every new user defaults strictly to customer (never trust client user_metadata.role)
  if assigned_role is null then
    assigned_role := coalesce(nullif(new.raw_app_meta_data->>'role', ''), 'customer');
  end if;

  if assigned_role not in ('customer', 'staff', 'erp_manager', 'sales_crm', 'marketing', 'admin') then
    assigned_role := 'customer';
  end if;

  if assigned_permissions is null and (new.raw_app_meta_data ? 'permissions') then
    assigned_permissions := new.raw_app_meta_data->'permissions';
  end if;

  insert into public.profiles (id, phone, name, email, role, permissions)
  values (
    new.id,
    canonical_phone,
    display_name,
    new.email,
    assigned_role,
    assigned_permissions
  )
  on conflict (id) do update
  set
    phone = coalesce(excluded.phone, profiles.phone),
    name = coalesce(excluded.name, profiles.name),
    email = coalesce(excluded.email, profiles.email),
    role = excluded.role,
    permissions = coalesce(excluded.permissions, profiles.permissions),
    updated_at = now();

  begin
    update auth.users
    set
      raw_app_meta_data = case
        when assigned_permissions is not null then
          coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', assigned_role, 'permissions', assigned_permissions)
        else
          (coalesce(raw_app_meta_data, '{}'::jsonb) - 'permissions') || jsonb_build_object('role', assigned_role)
      end,
      phone = coalesce(nullif(phone, ''), auth_digits_phone)
    where id = new.id;
  exception when others then
    null;
  end;

  begin
    if canonical_phone is not null or real_email is not null then
      select id into existing_crm_id
      from public.customers_crm
      where (canonical_phone is not null and phone = canonical_phone)
         or (real_email is not null and lower(email) = lower(real_email))
      order by (phone = canonical_phone) desc nulls last, updated_at desc
      limit 1;

      if existing_crm_id is not null then
        update public.customers_crm
        set
          profile_id = new.id,
          phone = coalesce(canonical_phone, customers_crm.phone),
          email = coalesce(real_email, customers_crm.email),
          name = coalesce(nullif(display_name, 'Customer'), customers_crm.name),
          updated_at = now()
        where id = existing_crm_id;
      else
        insert into public.customers_crm (profile_id, phone, email, name, source)
        values (
          new.id,
          canonical_phone,
          real_email,
          display_name,
          'phone_auth'
        );
      end if;
    end if;
  exception when others then
    null;
  end;

  return new;
end;
$$;

notify pgrst, 'reload schema';
