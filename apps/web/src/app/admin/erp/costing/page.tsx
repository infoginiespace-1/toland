import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { CostingAnalytics } from '@/components/admin/erp/costing-analytics';

export const dynamic = 'force-dynamic';

export default async function AdminErpCostingPage() {
  const supabase = createClient();

  const [
    { data: products },
    { data: boms },
    { data: productionOrders },
  ] = await Promise.all([
    supabase.from('products').select('*').order('name', { ascending: true }),
    supabase
      .from('boms')
      .select(`
        *,
        raw_material:raw_materials(id, name, unit_price, type)
      `),
    supabase.from('production_orders').select('*').order('created_at', { ascending: false }).limit(100),
  ]);

  return (
    <div className="space-y-6">
      <CostingAnalytics
        products={(products || []) as any[]}
        boms={(boms || []) as any[]}
        productionOrders={(productionOrders || []) as any[]}
      />
    </div>
  );
}
