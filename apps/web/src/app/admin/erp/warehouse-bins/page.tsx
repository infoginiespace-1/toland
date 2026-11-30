import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { WarehouseBinsManager } from '@/components/admin/erp/warehouse-bins-manager';

export const dynamic = 'force-dynamic';

export default async function AdminErpWarehouseBinsPage() {
  const supabase = createClient() as any;

  const [
    { data: bins },
    { data: products },
    { data: variants },
  ] = await Promise.all([
    supabase
      .from('erp_warehouse_bins')
      .select(`
        *,
        product:products(id, name),
        variant:product_variants(id, size, color, sku)
      `)
      .order('zone', { ascending: true })
      .order('bin_code', { ascending: true }),
    supabase.from('products').select('id, name').order('name', { ascending: true }).limit(200),
    supabase
      .from('product_variants')
      .select('id, product_id, size, color, sku, stock_qty')
      .order('sku', { ascending: true })
      .limit(500),
  ]);

  return (
    <div className="space-y-6">
      <WarehouseBinsManager
        initialBins={(bins || []) as any[]}
        initialProducts={(products || []) as any[]}
        initialVariants={(variants || []) as any[]}
      />
    </div>
  );
}
