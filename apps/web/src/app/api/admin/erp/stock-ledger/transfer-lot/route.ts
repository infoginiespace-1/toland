import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { verifyApiPermission } from '@/lib/admin-auth';
import { buildTolandVariantSku, normalizeSkuToken, parseLotMetadata } from '@/lib/sku-helper';

export const dynamic = 'force-dynamic';

function norm(s: unknown): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_stock_ledger', 'products']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const body = await request.json();
    const {
      source_product_id,
      target_product_id,
      items = [],
      auto_create_variants = true,
    } = body;

    if (!source_product_id || !target_product_id || source_product_id === target_product_id) {
      return NextResponse.json(
        { error: 'Valid Source Lot and different Target Lot are required' },
        { status: 400 }
      );
    }

    const validItems = (Array.isArray(items) ? items : []).filter(
      (it: any) => it.source_variant_id && Number(it.qty || 0) > 0
    );
    if (validItems.length === 0) {
      return NextResponse.json(
        { error: 'Select at least one variant with quantity > 0 to transfer' },
        { status: 400 }
      );
    }

    const [{ data: srcProd }, { data: tgtProd }, { data: tgtVarsRaw }] = await Promise.all([
      supabase.from('products').select('id, name, base_price').eq('id', source_product_id).single(),
      supabase.from('products').select('id, name, base_price').eq('id', target_product_id).single(),
      supabase
        .from('product_variants')
        .select('id, product_id, sku, size, color, stock_qty')
        .eq('product_id', target_product_id),
    ]);

    if (!srcProd || !tgtProd) {
      return NextResponse.json({ error: 'Source or Target Lot product not found' }, { status: 404 });
    }

    const tgtVars: any[] = tgtVarsRaw || [];
    const tgtLotMeta = parseLotMetadata(tgtProd.name);
    const tgtLotToken = normalizeSkuToken(tgtLotMeta.lotCode, 'LOT');
    const transferRefId = crypto.randomUUID();

    let transferredPcs = 0;
    let variantsCreated = 0;
    const ledgerRows: any[] = [];

    for (const item of validItems) {
      const qty = Math.round(Number(item.qty || 0));
      if (qty <= 0) continue;

      const { data: srcVar } = await supabase
        .from('product_variants')
        .select('id, sku, size, color, stock_qty')
        .eq('id', item.source_variant_id)
        .eq('product_id', source_product_id)
        .single();

      if (!srcVar) continue;
      const available = Number(srcVar.stock_qty || 0);
      const moveQty = Math.min(qty, available);
      if (moveQty <= 0) continue;

      // Find or create matching variant in Target Lot
      let tgtVar = tgtVars.find(
        (v) =>
          norm(v.size) === norm(srcVar.size) &&
          norm(v.color) === norm(srcVar.color)
      );

      if (!tgtVar && auto_create_variants) {
        const sku = buildTolandVariantSku({
          color: srcVar.color || 'INDIGO',
          size: srcVar.size,
          lot: tgtLotToken,
        });
        const { data: createdVar, error: varErr } = await supabase
          .from('product_variants')
          .insert({
            product_id: target_product_id,
            sku,
            size: srcVar.size,
            color: srcVar.color || null,
            price: Number(tgtProd.base_price || 999),
            stock_qty: 0,
          })
          .select('*')
          .single();

        if (!varErr && createdVar) {
          tgtVar = createdVar;
          tgtVars.push(createdVar);
          variantsCreated++;
        }
      }

      if (!tgtVar) continue;

      // Deduct from Source & Add to Target
      await supabase
        .from('product_variants')
        .update({ stock_qty: available - moveQty, updated_at: new Date().toISOString() })
        .eq('id', srcVar.id);

      const tgtNext = Number(tgtVar.stock_qty || 0) + moveQty;
      await supabase
        .from('product_variants')
        .update({ stock_qty: tgtNext, updated_at: new Date().toISOString() })
        .eq('id', tgtVar.id);

      tgtVar.stock_qty = tgtNext;
      transferredPcs += moveQty;

      ledgerRows.push(
        {
          item_type: 'finished_variant',
          item_id: srcVar.id,
          change: -moveQty,
          reason: 'adjustment',
          ref_id: transferRefId,
        },
        {
          item_type: 'finished_variant',
          item_id: tgtVar.id,
          change: moveQty,
          reason: 'adjustment',
          ref_id: transferRefId,
        }
      );
    }

    if (ledgerRows.length > 0) {
      const { error: ledErr } = await supabase.from('stock_ledger').insert(ledgerRows);
      if (ledErr) throw ledErr;
    }

    revalidatePath('/admin/erp/stock-ledger');
    revalidatePath('/admin/products');
    revalidatePath('/shop');

    return NextResponse.json({
      success: true,
      summary: {
        from: srcProd.name,
        to: tgtProd.name,
        transferred_pcs: transferredPcs,
        variants_created: variantsCreated,
        ledger_entries: ledgerRows.length,
      },
    });
  } catch (err: any) {
    console.error('[Stock Ledger Lot Transfer Error]:', err);
    return NextResponse.json({ error: err?.message || 'Transfer failed' }, { status: 500 });
  }
}
