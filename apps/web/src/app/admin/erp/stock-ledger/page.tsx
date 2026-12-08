import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { StockLedgerManager } from '@/components/admin/erp/stock-ledger-manager';

export const dynamic = 'force-dynamic';

export default async function AdminStockLedgerPage() {
  const supabase = createClient();

  const [{ data: ledger }, { data: rawMaterials }, { data: variants }, { data: products }] =
    await Promise.all([
      supabase
        .from('stock_ledger')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200),
      supabase
        .from('raw_materials')
        .select('id, name, unit, stock_qty')
        .order('name', { ascending: true }),
      supabase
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
        .order('created_at', { ascending: false }),
      supabase
        .from('products')
        .select('id, name, slug, base_price, mrp, created_at, updated_at')
        .order('name', { ascending: true }),
    ]);

  return (
    <div className="space-y-6">
      <StockLedgerManager
        ledger={(ledger || []) as any[]}
        rawMaterials={(rawMaterials || []) as any[]}
        variants={(variants || []) as any[]}
        products={(products || []) as any[]}
      />
    </div>
  );
}
