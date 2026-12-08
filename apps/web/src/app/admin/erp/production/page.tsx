import React from 'react';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { ProductionManager } from '@/components/admin/erp/production-manager';
import { buildDefaultStagesPayload } from '@/lib/production-stages-helper';

export const dynamic = 'force-dynamic';

export default async function AdminProductionPage({
  searchParams,
}: {
  searchParams?: { product?: string; variant?: string };
}) {
  const supabase = createClient();

  const [
    { data: productionOrders },
    { data: products },
    { data: variants },
    { data: boms },
    { data: qcInspections },
  ] = await Promise.all([
    supabase
      .from('production_orders')
      .select(`
        *,
        product:products (id, name, slug, is_active, base_price, mrp, hsn_code, images:product_images(id, path)),
        variant:product_variants (id, product_id, size, color, fit, wash, sku, barcode, stock_qty),
        stages:production_stages (*)
      `)
      .order('created_at', { ascending: false }),
    supabase
      .from('products')
      .select('id, name, slug, is_active, base_price, mrp, hsn_code, images:product_images(id, path)')
      .order('name', { ascending: true }),
    supabase
      .from('product_variants')
      .select('id, product_id, size, color, fit, wash, sku, barcode, stock_qty')
      .order('size', { ascending: true }),
    supabase
      .from('boms')
      .select(
        'id, product_id, raw_material_id, qty_per_piece, scrap_percent, raw_material:raw_materials(id, name, unit, stock_qty, unit_price)'
      ),
    supabase
      .from('erp_qc_inspections')
      .select('id, qc_no, status, pass_qty, rework_qty, reject_qty, production_order_id, inspection_type'),
  ]);

  const hydratedOrders = (productionOrders || []) as any[];
  const missingOrders = hydratedOrders.filter(
    (o) => o.status !== 'cancelled' && (!Array.isArray(o.stages) || o.stages.length === 0)
  );

  if (missingOrders.length > 0) {
    try {
      const adminDb = createAdminClient();
      const nowIso = new Date().toISOString();
      const backfillPayload = missingOrders.flatMap((o) => buildDefaultStagesPayload(o, nowIso));
      const { data: insertedStages } = await (adminDb.from('production_stages') as any)
        .insert(backfillPayload)
        .select('*');

      if (Array.isArray(insertedStages)) {
        const stagesByOrder = new Map<string, any[]>();
        for (const st of insertedStages) {
          const arr = stagesByOrder.get(st.production_order_id) || [];
          arr.push(st);
          stagesByOrder.set(st.production_order_id, arr);
        }
        for (const o of missingOrders) {
          o.stages = stagesByOrder.get(o.id) || o.stages || [];
        }
      }
    } catch (err) {
      console.error('[AdminProductionPage] Auto-backfill missing stages failed:', err);
    }
  }

  return (
    <div className="space-y-6">
      <ProductionManager
        productionOrders={hydratedOrders}
        products={(products || []) as any[]}
        variants={(variants || []) as any[]}
        boms={(boms || []) as any[]}
        qcInspections={(qcInspections || []) as any[]}
        initialProductId={searchParams?.product}
        initialVariantId={searchParams?.variant}
      />
    </div>
  );
}
