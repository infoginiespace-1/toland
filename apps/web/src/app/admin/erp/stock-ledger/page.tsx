import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { StockLedgerManager } from '@/components/admin/erp/stock-ledger-manager';
import { computeProductWipMap, hasActiveStageWork } from '@/lib/lot-classification';

export const dynamic = 'force-dynamic';

export default async function AdminStockLedgerPage() {
  const supabase = createClient();
  const adminDb = createAdminClient() as any;

  const [
    { data: ledger },
    { data: rawMaterials },
    { data: variants },
    { data: products },
    { data: productionOrders },
  ] = await Promise.all([
      supabase
        .from('stock_ledger')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200),
      supabase
        .from('raw_materials')
        .select('id, name, unit, stock_qty')
        .order('name', { ascending: true }),
      adminDb
        .from('product_variants')
        .select(`
          id,
          product_id,
          size,
          color,
          fit,
          wash,
          sku,
          stock_qty,
          created_at,
          updated_at,
          product:products (name)
        `)
        .order('created_at', { ascending: false })
        .range(0, 4999),
      adminDb
        .from('products')
        .select('id, name, slug, base_price, mrp, created_at, updated_at, category:categories(name)')
        .order('name', { ascending: true })
        .range(0, 1999),
      adminDb
        .from('production_orders')
        .select('id, product_id, status, planned_qty, stages:production_stages(stage, qty_in, qty_out, wastage, assigned_to, started_at, ended_at)')
        .neq('status', 'cancelled'),
    ]);

  const productionProductIds = Array.from(
    new Set(
      ((productionOrders || []) as any[])
        .filter(
          (po) =>
            po.product_id &&
            (po.status === 'in_progress' ||
              po.status === 'completed' ||
              hasActiveStageWork(po.stages))
        )
        .map((po) => String(po.product_id))
    )
  );

  const wipByProductId = computeProductWipMap((productionOrders || []) as any[]);

  return (
    <div className="space-y-6">
      <StockLedgerManager
        ledger={(ledger || []) as any[]}
        rawMaterials={(rawMaterials || []) as any[]}
        variants={(variants || []) as any[]}
        products={(products || []) as any[]}
        productionProductIds={productionProductIds}
        wipByProductId={wipByProductId}
      />
    </div>
  );
}
