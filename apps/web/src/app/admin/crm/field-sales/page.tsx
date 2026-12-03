import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { isPrimarySuperAdmin, resolveUserRole } from '@/lib/rbac';
import { FieldSalesManager } from '@/components/admin/crm/field-sales-manager';

export const dynamic = 'force-dynamic';

export default async function AdminFieldSalesPage() {
  const supabase = createClient() as any;
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profileRow } = user
    ? await supabase
        .from('profiles')
        .select('id, name, phone, role, permissions')
        .eq('id', user.id)
        .maybeSingle()
    : { data: null };

  const effectiveAuth = user
    ? {
        email: user.email,
        phone: user.phone,
        app_metadata: {
          ...(user.app_metadata || {}),
          ...(profileRow?.role ? { role: profileRow.role } : {}),
          ...(profileRow && profileRow.permissions !== undefined
            ? { permissions: profileRow.permissions }
            : {}),
        },
        user_metadata: user.user_metadata,
      }
    : null;

  const isSuper = isPrimarySuperAdmin(user);
  const role = resolveUserRole(effectiveAuth);
  const isManager = isSuper || (role !== 'field_sales' && role !== 'customer');

  const buildScoped = (table: string, orderCol: string) => {
    let q = supabase.from(table).select('*').order(orderCol, { ascending: false }).limit(200);
    if (!isManager && user?.id) {
      q = q.eq('rep_id', user.id);
    }
    return q;
  };

  const [
    visitsRes,
    collectionsRes,
    kitsRes,
    expensesRes,
    wholesaleRes,
    productsRes,
    variantsRes,
    tiersRes,
    repsRes,
  ] = await Promise.all([
    buildScoped('field_visits', 'visited_at'),
    buildScoped('field_collections', 'collected_at'),
    buildScoped('field_sample_kits', 'issued_at'),
    buildScoped('field_expenses', 'created_at'),
    supabase
      .from('erp_wholesale_orders')
      .select(
        'id, quote_no, buyer_name, buyer_company, buyer_phone, total_amount, paid_amount, payment_status, status, created_at'
      )
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false })
      .limit(100),
    supabase
      .from('products')
      .select('id, name, slug, base_price, mrp, gst_percent, is_active')
      .eq('is_active', true)
      .order('name', { ascending: true }),
    supabase
      .from('product_variants')
      .select('id, product_id, size, color, sku, price, stock_qty')
      .order('size', { ascending: true }),
    supabase.from('b2b_price_tiers').select('*').order('min_qty', { ascending: true }),
    isManager
      ? supabase
          .from('profiles')
          .select('id, name, phone, role')
          .in('role', ['field_sales', 'sales_crm', 'staff', 'admin'])
          .order('name', { ascending: true })
      : Promise.resolve({ data: [] }),
  ]);

  return (
    <FieldSalesManager
      initialVisits={(visitsRes.data || []) as any[]}
      initialCollections={(collectionsRes.data || []) as any[]}
      initialKits={(kitsRes.data || []) as any[]}
      initialExpenses={(expensesRes.data || []) as any[]}
      wholesaleOrders={(wholesaleRes.data || []) as any[]}
      products={(productsRes.data || []) as any[]}
      variants={(variantsRes.data || []) as any[]}
      tiers={(tiersRes.data || []) as any[]}
      reps={(repsRes.data || []) as any[]}
      isManager={isManager}
      currentRepName={profileRow?.name || (isSuper ? 'Super Admin' : 'Field Sales Rep')}
    />
  );
}
