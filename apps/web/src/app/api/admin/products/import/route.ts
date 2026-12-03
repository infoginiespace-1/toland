import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { verifyApiPermission } from '@/lib/admin-auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { buildTolandVariantSku } from '@/lib/sku-helper';

export const dynamic = 'force-dynamic';

interface LotImportRow {
  sku_code?: string;
  lot_no?: string;
  product_name: string;
  category?: string;
  fit?: string;
  colours?: string[];
  sizes?: string[];
  fabric?: string;
  mrp?: number;
  std_cost?: number;
  flow?: string;
  status?: string;
}

function slugify(val: string): string {
  return String(val || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['products', 'erp_overview']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const body = await request.json().catch(() => ({}));
    const rawLots: LotImportRow[] = Array.isArray(body.lots) ? body.lots : [];
    const activateZeroMrp = Boolean(body.activate_zero_mrp);

    if (rawLots.length === 0) {
      return NextResponse.json({ error: 'No product/lot rows provided to import' }, { status: 400 });
    }

    const adminDb = createAdminClient() as any;

    // 1. Ensure all categories exist
    const categoryIdBySlug = new Map<string, string>();
    const { data: existingCats } = await adminDb.from('categories').select('id, name, slug');
    for (const c of existingCats || []) {
      categoryIdBySlug.set(String(c.slug).toLowerCase(), c.id);
    }

    const uniqueCategoryNames = Array.from(
      new Set(
        rawLots
          .map((l) => String(l.category || 'Denim Jeans').trim())
          .filter(Boolean)
      )
    );

    for (const catName of uniqueCategoryNames) {
      const cSlug = slugify(catName) || 'denim-jeans';
      if (categoryIdBySlug.has(cSlug)) continue;
      const { data: createdCat } = await adminDb
        .from('categories')
        .upsert({ name: catName, slug: cSlug, is_active: true }, { onConflict: 'slug' })
        .select('id, slug')
        .single();
      if (createdCat?.id) {
        categoryIdBySlug.set(String(createdCat.slug).toLowerCase(), createdCat.id);
      }
    }

    // 2. Upsert products by Lot-based unique slug
    const productPayloads: any[] = [];
    const lotMetaBySlug = new Map<string, LotImportRow>();

    for (let i = 0; i < rawLots.length; i++) {
      const lot = rawLots[i];
      const prodName = String(lot.product_name || 'Denim Jeans').trim();
      const lotCode = String(lot.lot_no || lot.sku_code || `LOT-${i + 1}`).trim();
      const catName = String(lot.category || 'Denim Jeans').trim();
      const cSlug = slugify(catName) || 'denim-jeans';
      const categoryId = categoryIdBySlug.get(cSlug) || null;
      const mrpVal = Math.max(0, Number(lot.mrp || 0));
      const stdCost = Math.max(0, Number(lot.std_cost || 0));
      const statusStr = String(lot.status || 'Active').trim();
      const isActive =
        statusStr.toLowerCase() === 'active' && (mrpVal > 0 || activateZeroMrp);

      const displayTitle = `${prodName} — Lot ${lotCode}`;
      const pSlug = `lot-${slugify(lotCode)}-${slugify(prodName)}` || `lot-${i + 1}`;
      if (lotMetaBySlug.has(pSlug)) continue;
      lotMetaBySlug.set(pSlug, lot);

      const descParts = [
        `Lot: ${lotCode}`,
        lot.sku_code ? `Ref SKU: ${lot.sku_code}` : '',
        lot.fit ? `Fit: ${lot.fit}` : '',
        lot.fabric ? `Fabric: ${lot.fabric}` : '',
        lot.flow ? `Flow: ${lot.flow}` : '',
        stdCost > 0 ? `Std Cost: ₹${stdCost.toFixed(2)}` : '',
        `Status: ${statusStr}`,
      ].filter(Boolean);

      productPayloads.push({
        name: displayTitle,
        slug: pSlug,
        description: descParts.join(' | '),
        category_id: categoryId,
        base_price: mrpVal,
        mrp: mrpVal,
        is_active: isActive,
      });
    }

    const { data: upsertedProducts, error: prodErr } = await adminDb
      .from('products')
      .upsert(productPayloads, { onConflict: 'slug' })
      .select('id, slug');

    if (prodErr) {
      throw new Error(`Products upsert failed: ${prodErr.message}`);
    }

    // 3. Expand Colours x Sizes into product_variants (batched)
    const variantRows: any[] = [];
    const seenSkus = new Set<string>();

    for (const prod of upsertedProducts || []) {
      const lot = lotMetaBySlug.get(prod.slug);
      if (!lot) continue;

      const lotCode = String(lot.lot_no || lot.sku_code || 'STD').trim();
      const fitVal = String(lot.fit || 'Regular').trim();
      const mrpVal = Math.max(0, Number(lot.mrp || 0));

      const colours =
        Array.isArray(lot.colours) && lot.colours.length > 0
          ? lot.colours.map((c) => String(c).trim()).filter((c) => c && c !== '—' && c !== '-')
          : [];
      const finalColours = colours.length > 0 ? colours : ['Standard'];

      const sizes =
        Array.isArray(lot.sizes) && lot.sizes.length > 0
          ? lot.sizes.map((s) => String(s).trim()).filter(Boolean)
          : ['MIX'];

      for (const colorVal of finalColours) {
        for (const sizeVal of sizes) {
          let sku = buildTolandVariantSku({
            color: colorVal,
            size: sizeVal,
            lot: lotCode,
            garmentType: lot.product_name,
          });
          if (seenSkus.has(sku)) {
            sku = `${sku}-${variantRows.length + 1}`;
          }
          seenSkus.add(sku);

          variantRows.push({
            product_id: prod.id,
            sku,
            size: sizeVal,
            fit: fitVal,
            color: colorVal,
            wash: 'Raw',
            price: mrpVal,
            stock_qty: 0,
            barcode: sku,
          });
        }
      }
    }

    let variantsUpserted = 0;
    const BATCH_SIZE = 200;
    for (let i = 0; i < variantRows.length; i += BATCH_SIZE) {
      const chunk = variantRows.slice(i, i + BATCH_SIZE);
      const { error: varErr } = await adminDb
        .from('product_variants')
        .upsert(chunk, { onConflict: 'sku' });
      if (varErr) {
        throw new Error(`Variants upsert failed (batch ${i / BATCH_SIZE + 1}): ${varErr.message}`);
      }
      variantsUpserted += chunk.length;
    }

    try {
      revalidatePath('/products');
      revalidatePath('/admin/products');
      revalidatePath('/');
    } catch {
      // Ignore revalidation errors outside Next request lifecycle
    }

    return NextResponse.json({
      success: true,
      products_upserted: upsertedProducts?.length || productPayloads.length,
      variants_upserted: variantsUpserted,
      categories_ensured: uniqueCategoryNames.length,
    });
  } catch (err: any) {
    console.error('[Products Import Error]:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to import product lots' },
      { status: 500 }
    );
  }
}
