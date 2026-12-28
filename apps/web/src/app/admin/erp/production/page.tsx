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

  const adminDb = createAdminClient() as any;
  const [
    { data: productionOrders },
    { data: products },
    { data: variants },
    { data: boms },
    { data: qcInspections },
    { data: fabricRolls },
    { data: karigars },
    { data: washingRecipes },
    { data: warehouseBins },
    { data: productionOperations },
    { data: operationRates },
    { data: stageChallans },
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
    adminDb
      .from('erp_fabric_rolls')
      .select('id, roll_no, raw_material_id, mill_name, lot_no, shade, initial_meters, current_meters, status, raw_material:raw_materials(id, name, unit)')
      .order('created_at', { ascending: false })
      .limit(300),
    (supabase as any)
      .from('erp_karigars')
      .select('id, name, phone, department, rate_per_piece, is_active')
      .eq('is_active', true)
      .order('name', { ascending: true }),
    (supabase as any)
      .from('erp_washing_recipes')
      .select('id, recipe_code, recipe_name, wash_type')
      .order('recipe_name', { ascending: true }),
    (supabase as any)
      .from('erp_warehouse_bins')
      .select('id, zone_code, bin_code, aisle, rack, description')
      .order('zone_code', { ascending: true }),
    (supabase as any)
      .from('erp_production_operations')
      .select('id, code, name, section, piece_rate, sequence_order')
      .eq('is_active', true)
      .order('sequence_order', { ascending: true }),
    (supabase as any)
      .from('erp_operation_rates')
      .select('*')
      .order('operation_name', { ascending: true }),
    (supabase as any)
      .from('erp_job_work_challans')
      .select('id, challan_no, production_order_id, process_stage, karigar_id, qty_returned, qty_rejected, total_wage, notes, karigar:erp_karigars(id, name)')
      .not('production_order_id', 'is', null)
      .order('created_at', { ascending: false })
      .limit(500),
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
        fabricRolls={(fabricRolls || []) as any[]}
        karigars={(karigars || []) as any[]}
        washingRecipes={((washingRecipes || []) as any[]).map((r: any) => ({
          ...r,
          name: r.recipe_name || r.name || r.recipe_code || 'Wash Recipe',
        }))}
        warehouseBins={(warehouseBins || []) as any[]}
        operationRates={(() => {
          const merged: Array<{ id: string; name: string; section?: string; piece_rate?: number }> = [];
          const seen = new Set<string>();
          for (const op of (productionOperations || []) as any[]) {
            const label = String(op.name || '').trim();
            if (!label) continue;
            seen.add(label.toLowerCase());
            merged.push({
              id: op.id,
              name: label,
              section: op.section || 'stitching',
              piece_rate: Number(op.piece_rate || 0),
            });
          }
          for (const r of (operationRates || []) as any[]) {
            const label = String(r.operation_name || r.name || '').trim();
            if (!label || seen.has(label.toLowerCase())) continue;
            seen.add(label.toLowerCase());
            merged.push({
              id: r.id,
              name: label,
              section: r.section || r.stage || 'stitching',
              piece_rate: Number(r.rate_per_piece ?? r.piece_rate ?? r.rate_inr ?? 0),
            });
          }
          return merged;
        })()}
        stageChallans={(stageChallans || []) as any[]}
        initialProductId={searchParams?.product}
        initialVariantId={searchParams?.variant}
      />
    </div>
  );
}
