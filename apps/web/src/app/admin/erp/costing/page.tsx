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
    { data: operations },
    { data: lotCostings },
    { data: rateMaster },
  ] = await Promise.all([
    supabase.from('products').select('*').order('name', { ascending: true }),
    supabase
      .from('boms')
      .select(`
        *,
        raw_material:raw_materials(id, name, unit_price, type)
      `),
    supabase.from('production_orders').select('*').order('created_at', { ascending: false }).limit(100),
    (supabase as any)
      .from('erp_production_operations')
      .select('id, code, name, section, piece_rate, sequence_order')
      .eq('is_active', true)
      .order('sequence_order', { ascending: true }),
    (supabase as any)
      .from('erp_costings')
      .select('*, product:products(id, name, base_price, mrp)')
      .order('target_cost_per_piece', { ascending: false }),
    (supabase as any)
      .from('erp_operation_rates')
      .select('*')
      .order('operation_name', { ascending: true }),
  ]);

  return (
    <div className="space-y-6">
      <CostingAnalytics
        products={(products || []) as any[]}
        boms={(boms || []) as any[]}
        productionOrders={(productionOrders || []) as any[]}
        operations={(operations || []) as any[]}
        lotCostings={(lotCostings || []) as any[]}
        rateMaster={(rateMaster || []) as any[]}
      />
    </div>
  );
}
