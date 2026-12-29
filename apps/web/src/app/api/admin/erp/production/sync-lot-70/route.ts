import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyApiPermission } from '@/lib/admin-auth';
import { logUserActivity } from '@/lib/activity-logger';
import { buildTolandVariantSku } from '@/lib/sku-helper';
import { resolveOrCreateProductCategoryId } from '@/lib/category-resolver';
import { encodeStageAssignedWithMeta } from '@/lib/production-stages-helper';

export const dynamic = 'force-dynamic';

const LOT_70_COLORS: Array<{
  color: string;
  wash: string;
  sizes: Record<'28' | '30' | '32' | '34', number>;
}> = [
  { color: 'Sky', wash: 'DX (Sapata)', sizes: { '28': 20, '30': 19, '32': 20, '34': 10 } },
  { color: 'Pista', wash: 'Hard Wash (Sapata)', sizes: { '28': 19, '30': 19, '32': 19, '34': 10 } },
  { color: 'Cream', wash: 'Shopping (Sapata)', sizes: { '28': 19, '30': 19, '32': 19, '34': 10 } },
  { color: 'Light Blue', wash: 'Smoke (Sapata)', sizes: { '28': 19, '30': 19, '32': 19, '34': 9 } },
  { color: 'Dark Grey', wash: 'Neutral (Sapata)', sizes: { '28': 19, '30': 19, '32': 19, '34': 9 } },
];

export async function POST() {
  try {
    const auth = await verifyApiPermission('erp_production');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const adminDb = createAdminClient() as any;

    // 1. Find or create Lot 70 Product
    const { data: candidates } = await adminDb
      .from('products')
      .select('id, name, slug, mrp, base_price')
      .or('slug.ilike.%lot-70%,name.ilike.%Lot 70%');

    let product = (candidates || []).find((p: any) =>
      /\blot[\s\-_#]*70\b/i.test(`${p.name || ''} ${p.slug || ''}`)
    );

    if (!product) {
      const categoryId = await resolveOrCreateProductCategoryId(adminDb, {
        name: 'TOLAND Denim — Lot 70 Straight Fit',
        garmentType: 'jeans',
      });
      const { data: createdProd, error: prodErr } = await adminDb
        .from('products')
        .insert({
          name: 'TOLAND Denim — Lot 70 (Straight Fit)',
          slug: 'toland-denim-lot-70',
          category_id: categoryId,
          mrp: 1270,
          base_price: 590,
          is_active: true,
        })
        .select('id, name, slug, mrp, base_price')
        .single();

      if (prodErr || !createdProd) {
        throw prodErr || new Error('Failed to create Lot 70 product');
      }
      product = createdProd;
    } else if (Number(product.mrp || 0) !== 1270) {
      await adminDb
        .from('products')
        .update({ mrp: 1270, updated_at: new Date().toISOString() })
        .eq('id', product.id);
    }

    // 2. Ensure 5 colors x 4 sizes (20 variants) exist for Lot 70 without overwriting packed stock
    const { data: existingVars } = await adminDb
      .from('product_variants')
      .select('id, size, color, sku, stock_qty')
      .eq('product_id', product.id);

    const varMap = new Map<string, any>();
    for (const v of existingVars || []) {
      const k = `${String(v.color || '').trim().toLowerCase()}__${String(v.size || '').trim()}`;
      varMap.set(k, v);
    }

    let variantsCreated = 0;
    const sizeAllocations: Array<{
      variant_id: string;
      color: string;
      size: string;
      sku: string;
      planned_qty: number;
      completed_qty: number;
    }> = [];

    for (const entry of LOT_70_COLORS) {
      for (const sz of ['28', '30', '32', '34'] as const) {
        const k = `${entry.color.toLowerCase()}__${sz}`;
        let existing = varMap.get(k);
        const wipQty = entry.sizes[sz];

        if (!existing) {
          let sku = buildTolandVariantSku({
            color: entry.color,
            size: sz,
            lot: '70',
            garmentType: 'jeans',
          });
          const { data: skuClash } = await adminDb
            .from('product_variants')
            .select('id')
            .eq('sku', sku)
            .maybeSingle();
          if (skuClash?.id) {
            sku = `${sku}-L70`;
          }

          const { data: inserted, error: insErr } = await adminDb
            .from('product_variants')
            .insert({
              product_id: product.id,
              size: sz,
              color: entry.color,
              fit: 'Straight Fit',
              wash: entry.wash,
              sku,
              stock_qty: 0,
            })
            .select('id, size, color, sku, stock_qty')
            .single();

          if (insErr || !inserted) {
            throw insErr || new Error(`Failed to create Lot 70 variant ${entry.color} ${sz}`);
          }
          existing = inserted;
          variantsCreated++;
        }

        sizeAllocations.push({
          variant_id: existing.id,
          color: entry.color,
          size: sz,
          sku: existing.sku || '',
          planned_qty: wipQty,
          completed_qty: 0,
        });
      }
    }

    // 3. Find or create active Production Order for Lot 70
    const { data: existingPos } = await adminDb
      .from('production_orders')
      .select('id, order_no, batch_no, status')
      .eq('product_id', product.id)
      .neq('status', 'cancelled')
      .order('created_at', { ascending: false });

    let po = (existingPos || [])[0];
    const nowIso = new Date().toISOString();

    if (!po) {
      const { data: createdPo, error: poErr } = await adminDb
        .from('production_orders')
        .insert({
          product_id: product.id,
          order_no: 'PO-LOT-70',
          batch_no: 'LOT-70-SF',
          status: 'in_progress',
          planned_qty: 336,
          completed_qty: 0,
          size_allocations: sizeAllocations,
          notes:
            'Synced from Toland Production Tracker (Pitambara Tex 356 mtr, 336 cut, 335 stitched, 335 washed across 5 colors, Press & Pack WIP: 199 pressed / 200 button / 152 dhaga).',
        })
        .select('id, order_no, batch_no, status')
        .single();

      if (poErr || !createdPo) {
        throw poErr || new Error('Failed to create Lot 70 production batch');
      }
      po = createdPo;
    } else {
      await adminDb
        .from('production_orders')
        .update({
          status: 'in_progress',
          planned_qty: 336,
          size_allocations: sizeAllocations,
          updated_at: nowIso,
        })
        .eq('id', po.id);
    }

    // 4. Replace stages on this Lot 70 batch with exact Tracker stage progress
    await adminDb
      .from('production_stages')
      .delete()
      .eq('production_order_id', po.id);

    const stagesPayload = [
      {
        production_order_id: po.id,
        stage: 'cutting',
        qty_in: 336,
        qty_out: 336,
        wastage: 0,
        assigned_to: encodeStageAssignedWithMeta('Cutting Master', {
          master_name: 'Cutting Master',
          fabric_name: 'Pitambara Tex Denim (356 mtr, 48 layer, ratio 2-2-2-1)',
          issued_meters: 356,
          net_used_meters: 356,
          meters_per_piece: 1.06,
        }),
        started_at: '2026-10-03T09:00:00.000Z',
        ended_at: '2026-10-03T18:00:00.000Z',
      },
      {
        production_order_id: po.id,
        stage: 'stitching',
        qty_in: 336,
        qty_out: 335,
        wastage: 0,
        assigned_to: encodeStageAssignedWithMeta('Stitching Unit (Bihar)', {
          master_name: 'Stitching Unit (Bihar)',
        }),
        started_at: '2026-12-09T09:00:00.000Z',
        ended_at: null,
      },
      {
        production_order_id: po.id,
        stage: 'washing',
        qty_in: 335,
        qty_out: 335,
        wastage: 0,
        assigned_to: encodeStageAssignedWithMeta('Ali Hussain', {
          master_name: 'Ali Hussain',
          wash_type: '5-Color Sapata (DX/Hard/Shopping/Smoke/Neutral)',
          chemical_notes: 'Challan 264 (15-12-26): Sky 69, Pista 67, Cream 67, Light Blue 66, Dark Grey 66',
        }),
        started_at: '2026-12-10T09:00:00.000Z',
        ended_at: '2026-12-15T18:00:00.000Z',
      },
      {
        production_order_id: po.id,
        stage: 'finishing',
        qty_in: 335,
        qty_out: 199,
        wastage: 0,
        assigned_to: encodeStageAssignedWithMeta('Sanjay Prasad', {
          master_name: 'Sanjay Prasad',
          finishing_checklist: 'WIP: 199 pressed, 200 button/buttonhole (Ali), 152 dhaga cutting (Sanjay/Shanti)',
        }),
        started_at: '2026-12-17T09:00:00.000Z',
        ended_at: null,
      },
      {
        production_order_id: po.id,
        stage: 'packing',
        qty_in: 0,
        qty_out: 0,
        wastage: 0,
        assigned_to: encodeStageAssignedWithMeta('Sanjay Prasad', {
          master_name: 'Sanjay Prasad',
        }),
        started_at: null,
        ended_at: null,
      },
    ];

    const { error: stgErr } = await adminDb
      .from('production_stages')
      .insert(stagesPayload);
    if (stgErr) throw stgErr;

    await logUserActivity({
      user: auth.user,
      entityType: 'production_order',
      entityId: po.id,
      action: 'sync_lot_70_tracker',
      description: `Synced Lot 70 from Toland Production Tracker (${variantsCreated} variants created, 336 cut / 335 stitched & washed / 199 pressed WIP).`,
    });

    revalidatePath('/admin/erp/stock-ledger');
    revalidatePath('/admin/erp/production');

    return NextResponse.json({
      success: true,
      productId: product.id,
      productionOrderId: po.id,
      variantsCreated,
      message: `Lot 70 synced! ${variantsCreated} size/color variants ready & 335 pcs Press & Pack WIP updated.`,
    });
  } catch (err: any) {
    console.error('[Sync Lot 70 Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
