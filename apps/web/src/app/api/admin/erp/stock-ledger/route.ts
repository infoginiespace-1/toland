import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { logUserActivity } from '@/lib/activity-logger';
import {
  buildTolandVariantSku,
  inferLotFromText,
  parseLotMetadata,
} from '@/lib/sku-helper';
import { resolveOrCreateProductCategoryId } from '@/lib/category-resolver';

export const dynamic = 'force-dynamic';

function normToken(v: unknown): string {
  return String(v ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export async function GET() {
  try {
    const auth = await verifyApiPermission('erp_stock_ledger');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient();

    const { data: entries, error } = await supabase
      .from('stock_ledger')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) throw error;

    return NextResponse.json({ success: true, ledger: entries || [] });
  } catch (err: any) {
    console.error('[Admin Stock Ledger GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_stock_ledger');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const body = await request.json();

    // -------------------------------------------------------------------------
    // MODE A: Upsert Lot x Color x Sizes Matrix
    // -------------------------------------------------------------------------
    if (body.action === 'upsert_matrix') {
      let productId = String(body.product_id || '').trim();
      const newLotName = String(body.new_lot_name || '').trim();
      const color = String(body.color || 'Standard').trim() || 'Standard';
      const fit = String(body.fit || '').trim() || null;
      const wash = String(body.wash || '').trim() || null;
      const mode: 'set' | 'add' = body.mode === 'add' ? 'add' : 'set';
      const sizesInput = Array.isArray(body.sizes) ? body.sizes : [];

      if (!productId && !newLotName) {
        return NextResponse.json(
          { error: 'Select an existing Lot/Style or enter a new Lot name' },
          { status: 400 }
        );
      }

      // Resolve or create Product (Lot)
      let productName = '';
      if (!productId && newLotName) {
        const meta = parseLotMetadata(newLotName);
        const { data: existingProd } = await supabase
          .from('products')
          .select('id, name')
          .or(`slug.eq.${meta.defaultSlug},name.ilike.${meta.defaultProductName}`)
          .maybeSingle();

        if (existingProd?.id) {
          productId = existingProd.id;
          productName = existingProd.name;
        } else {
          const categoryId = await resolveOrCreateProductCategoryId(supabase, {
            name: meta.defaultProductName,
            garmentType: meta.garmentType,
          });
          const { data: createdProd, error: prodErr } = await supabase
            .from('products')
            .insert({
              name: meta.defaultProductName,
              slug: `${meta.defaultSlug}-${Date.now().toString().slice(-4)}`,
              category_id: categoryId,
              base_price: 550,
              mrp: 1499,
              is_active: true,
            })
            .select('id, name')
            .single();
          if (prodErr || !createdProd) throw prodErr || new Error('Failed to create Lot product');
          productId = createdProd.id;
          productName = createdProd.name;
        }
      } else {
        const { data: prod } = await supabase
          .from('products')
          .select('id, name')
          .eq('id', productId)
          .single();
        if (!prod) {
          return NextResponse.json({ error: 'Selected Lot/Product not found' }, { status: 404 });
        }
        productName = prod.name;
      }

      const lotCode = inferLotFromText(productName);

      // Load existing variants for this product to prevent duplicates
      const { data: existingVariants, error: varErr } = await supabase
        .from('product_variants')
        .select('id, size, color, sku, stock_qty')
        .eq('product_id', productId);
      if (varErr) throw varErr;

      let createdCount = 0;
      let updatedCount = 0;

      for (const row of sizesInput) {
        const sizeLabel = String(row?.size || '').trim();
        const qtyNum = Math.max(0, Math.round(Number(row?.qty ?? 0)));
        if (!sizeLabel || !Number.isFinite(qtyNum)) continue;

        const match = (existingVariants || []).find(
          (v: any) =>
            normToken(v.size) === normToken(sizeLabel) &&
            normToken(v.color || 'Standard') === normToken(color)
        );

        if (match) {
          const currentQty = Number(match.stock_qty || 0);
          const nextQty = mode === 'add' ? currentQty + qtyNum : qtyNum;
          const delta = nextQty - currentQty;

          const { error: updErr } = await supabase
            .from('product_variants')
            .update({
              stock_qty: nextQty,
              color,
              ...(fit ? { fit } : {}),
              ...(wash ? { wash } : {}),
              updated_at: new Date().toISOString(),
            })
            .eq('id', match.id);
          if (updErr) throw updErr;

          if (delta !== 0) {
            await supabase.from('stock_ledger').insert({
              item_type: 'finished_variant',
              item_id: match.id,
              change: delta,
              reason: mode === 'add' ? 'production_in' : 'adjustment',
            });
          }
          updatedCount++;
        } else {
          if (qtyNum === 0 && mode === 'add') continue;
          let sku = buildTolandVariantSku({ color, size: sizeLabel, lot: lotCode });
          const { data: skuClash } = await supabase
            .from('product_variants')
            .select('id')
            .eq('sku', sku)
            .maybeSingle();
          if (skuClash?.id) {
            sku = `${sku}-${Math.floor(10 + Math.random() * 89)}`;
          }

          const { data: newVar, error: insErr } = await supabase
            .from('product_variants')
            .insert({
              product_id: productId,
              size: sizeLabel,
              color,
              fit,
              wash,
              sku,
              stock_qty: qtyNum,
            })
            .select('id')
            .single();
          if (insErr || !newVar) throw insErr || new Error(`Failed to insert size ${sizeLabel}`);

          if (qtyNum > 0) {
            await supabase.from('stock_ledger').insert({
              item_type: 'finished_variant',
              item_id: newVar.id,
              change: qtyNum,
              reason: 'production_in',
            });
          }
          createdCount++;
        }
      }

      revalidatePath('/admin/erp/stock-ledger');
      revalidatePath('/admin/products');

      return NextResponse.json({
        success: true,
        message: `Matrix saved: ${createdCount} size(s) created, ${updatedCount} updated.`,
        created: createdCount,
        updated: updatedCount,
      });
    }

    // -------------------------------------------------------------------------
    // MODE B: Single Stock Adjustment (Existing Ledger Flow)
    // -------------------------------------------------------------------------
    const { item_type, item_id, change, reason = 'adjustment', ref_id } = body;

    if (!item_type || !item_id || change === undefined || Number(change) === 0) {
      return NextResponse.json(
        { error: 'Valid item_type, item_id, and non-zero change quantity are required' },
        { status: 400 }
      );
    }

    const changeVal = Number(change);

    const { error: ledgerErr } = await supabase.from('stock_ledger').insert({
      item_type,
      item_id,
      change: changeVal,
      reason,
      ref_id: ref_id || null,
    });

    if (ledgerErr) throw ledgerErr;

    if (item_type === 'raw_material') {
      const { data: rm } = await supabase
        .from('raw_materials')
        .select('stock_qty')
        .eq('id', item_id)
        .single();
      const currentQty = Number(rm?.stock_qty || 0);
      const newQty = Math.max(0, currentQty + changeVal);
      await supabase
        .from('raw_materials')
        .update({ stock_qty: newQty, updated_at: new Date().toISOString() })
        .eq('id', item_id);
    } else if (item_type === 'finished_variant') {
      const { data: variant } = await supabase
        .from('product_variants')
        .select('stock_qty')
        .eq('id', item_id)
        .single();
      const currentQty = Number(variant?.stock_qty || 0);
      const newQty = Math.max(0, currentQty + changeVal);
      await supabase
        .from('product_variants')
        .update({ stock_qty: newQty, updated_at: new Date().toISOString() })
        .eq('id', item_id);
    }

    revalidatePath('/admin/erp/stock-ledger');
    revalidatePath('/admin/products');

    await logUserActivity({
      user: auth.user,
      entityType: 'stock_ledger',
      entityId: item_id,
      action: 'stock_adjusted',
      description: `Adjusted ${item_type} stock by ${changeVal > 0 ? `+${changeVal}` : changeVal} (${reason})`,
    });

    return NextResponse.json({
      success: true,
      message: 'Stock adjusted and ledger recorded successfully',
    });
  } catch (err: any) {
    console.error('[Admin Stock Ledger POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_stock_ledger');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const body = await request.json();

    const variantId = String(body.variant_id || '').trim();
    if (!variantId) {
      return NextResponse.json({ error: 'variant_id is required' }, { status: 400 });
    }

    const { data: existing, error: fetchErr } = await supabase
      .from('product_variants')
      .select('id, stock_qty, color, size, fit, wash')
      .eq('id', variantId)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Variant not found' }, { status: 404 });
    }

    const oldQty = Number(existing.stock_qty || 0);
    const nextQty =
      body.stock_qty !== undefined
        ? Math.max(0, Math.round(Number(body.stock_qty)))
        : oldQty;
    const delta = nextQty - oldQty;

    const updatePayload: Record<string, any> = {
      stock_qty: nextQty,
      updated_at: new Date().toISOString(),
    };
    if (body.color !== undefined) updatePayload.color = String(body.color).trim() || 'Standard';
    if (body.size !== undefined) updatePayload.size = String(body.size).trim() || existing.size;
    if (body.fit !== undefined) updatePayload.fit = String(body.fit).trim() || null;
    if (body.wash !== undefined) updatePayload.wash = String(body.wash).trim() || null;

    const { error: updErr } = await supabase
      .from('product_variants')
      .update(updatePayload)
      .eq('id', variantId);
    if (updErr) throw updErr;

    if (delta !== 0) {
      await supabase.from('stock_ledger').insert({
        item_type: 'finished_variant',
        item_id: variantId,
        change: delta,
        reason: 'adjustment',
      });
    }

    revalidatePath('/admin/erp/stock-ledger');
    revalidatePath('/admin/products');

    return NextResponse.json({
      success: true,
      message: 'Variant stock updated',
      stock_qty: nextQty,
      delta,
    });
  } catch (err: any) {
    console.error('[Admin Stock Ledger PATCH Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await verifyApiPermission('erp_stock_ledger');
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }
    const supabase = createClient() as any;
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const type = searchParams.get('type') || 'ledger';

    if (!id) {
      return NextResponse.json({ error: 'ID required' }, { status: 400 });
    }

    // -------------------------------------------------------------------------
    // Delete a Finished Variant safely (soft-zero if linked to orders)
    // -------------------------------------------------------------------------
    if (type === 'variant') {
      const { data: existing } = await supabase
        .from('product_variants')
        .select('id, stock_qty')
        .eq('id', id)
        .maybeSingle();

      if (!existing) {
        return NextResponse.json({ error: 'Variant not found' }, { status: 404 });
      }

      const { error: delErr } = await supabase
        .from('product_variants')
        .delete()
        .eq('id', id);

      if (delErr) {
        // Likely FK reference from order_items — safely set stock_qty to 0 instead
        const oldQty = Number(existing.stock_qty || 0);
        await supabase
          .from('product_variants')
          .update({ stock_qty: 0, updated_at: new Date().toISOString() })
          .eq('id', id);
        if (oldQty > 0) {
          await supabase.from('stock_ledger').insert({
            item_type: 'finished_variant',
            item_id: id,
            change: -oldQty,
            reason: 'adjustment',
          });
        }
        revalidatePath('/admin/erp/stock-ledger');
        revalidatePath('/admin/products');
        return NextResponse.json({
          success: true,
          softZeroed: true,
          message: 'Variant is linked to past orders — stock safely set to 0.',
        });
      }

      revalidatePath('/admin/erp/stock-ledger');
      revalidatePath('/admin/products');
      return NextResponse.json({ success: true, message: 'Variant deleted' });
    }

    // -------------------------------------------------------------------------
    // Delete a Ledger Entry AND reverse its stock impact
    // -------------------------------------------------------------------------
    const { data: entry } = await supabase
      .from('stock_ledger')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (!entry) {
      return NextResponse.json({ error: 'Ledger entry not found' }, { status: 404 });
    }

    const reverseDelta = -Number(entry.change || 0);
    if (reverseDelta !== 0 && entry.item_id) {
      if (entry.item_type === 'raw_material') {
        const { data: rm } = await supabase
          .from('raw_materials')
          .select('stock_qty')
          .eq('id', entry.item_id)
          .maybeSingle();
        if (rm) {
          await supabase
            .from('raw_materials')
            .update({
              stock_qty: Math.max(0, Number(rm.stock_qty || 0) + reverseDelta),
              updated_at: new Date().toISOString(),
            })
            .eq('id', entry.item_id);
        }
      } else if (entry.item_type === 'finished_variant') {
        const { data: v } = await supabase
          .from('product_variants')
          .select('stock_qty')
          .eq('id', entry.item_id)
          .maybeSingle();
        if (v) {
          await supabase
            .from('product_variants')
            .update({
              stock_qty: Math.max(0, Number(v.stock_qty || 0) + reverseDelta),
              updated_at: new Date().toISOString(),
            })
            .eq('id', entry.item_id);
        }
      }
    }

    const { error: delLedgerErr } = await supabase.from('stock_ledger').delete().eq('id', id);
    if (delLedgerErr) throw delLedgerErr;

    revalidatePath('/admin/erp/stock-ledger');
    revalidatePath('/admin/products');
    return NextResponse.json({
      success: true,
      message: 'Ledger entry deleted & stock reversed',
    });
  } catch (err: any) {
    console.error('[Admin Stock Ledger DELETE Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}
