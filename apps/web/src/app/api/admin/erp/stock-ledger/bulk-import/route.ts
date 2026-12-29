import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import crypto from 'crypto';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyApiPermission } from '@/lib/admin-auth';
import {
  buildTolandVariantSku,
  inferCategoryKeywordsFromFit,
  inferLotFromText,
  normalizeSkuToken,
  parseLotMetadata,
  parseTolandVariantSku,
} from '@/lib/sku-helper';
import { resolveOrCreateProductCategoryId } from '@/lib/category-resolver';

export const dynamic = 'force-dynamic';

interface BulkImportRowInput {
  lot_raw: string;
  lot_code?: string;
  garment_type?: string;
  fit?: string;
  color: string;
  location?: string;
  unit_cost?: number;
  unit_mrp?: number;
  sizes: Record<string, number>;
  custom_skus?: Record<string, string>;
}

interface LotMappingOverride {
  action?: 'match' | 'create' | 'skip';
  product_id?: string;
  product_name?: string;
  category_id?: string;
  is_active?: boolean;
  base_price?: number;
  mrp?: number;
  gst_percent?: number;
}

function matchCategoryIdByKeywords(
  keywords: string[],
  categories: Array<{ id: string; name: string; slug: string }>
): string | null {
  for (const kw of keywords) {
    const found = categories.find(
      (c) => c.name.toLowerCase().includes(kw) || c.slug.toLowerCase().includes(kw)
    );
    if (found) return found.id;
  }
  return categories[0]?.id || null;
}

/**
 * GET: Returns live products, categories, variants & existing warehouse zones
 * for preview-time lot matching and SKU reconciliation.
 */
export async function GET() {
  try {
    const auth = await verifyApiPermission(['erp_stock_ledger', 'erp_warehouse_bins', 'products']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const supabase = createClient() as any;
    const [
      { data: products, error: pErr },
      { data: categories, error: cErr },
      { data: variants, error: vErr },
      { data: bins },
    ] = await Promise.all([
      supabase
        .from('products')
        .select('id, name, slug, category_id, base_price, mrp, gst_percent, is_active')
        .order('created_at', { ascending: false })
        .limit(500),
      supabase
        .from('categories')
        .select('id, name, slug')
        .order('sort', { ascending: true }),
      supabase
        .from('product_variants')
        .select('id, product_id, sku, size, color, stock_qty, price')
        .limit(2000),
      supabase
        .from('erp_warehouse_bins')
        .select('zone')
        .limit(500),
    ]);

    if (pErr) throw pErr;
    if (cErr) throw cErr;
    if (vErr) throw vErr;

    // Infer lot -> product mapping from existing variants (TPL-COLOR-SIZE-LOT) & product slugs/names
    const lotToProductId: Record<string, string> = {};
    for (const v of variants || []) {
      const parsed = parseTolandVariantSku(v.sku);
      if (parsed?.lotToken && v.product_id && !lotToProductId[parsed.lotToken]) {
        lotToProductId[parsed.lotToken] = v.product_id;
      }
    }
    for (const p of products || []) {
      const inferred = inferLotFromText(`${p.name} ${p.slug}`, '');
      if (inferred && !lotToProductId[inferred]) {
        lotToProductId[inferred] = p.id;
      }
    }

    const zones = Array.from(
      new Set((bins || []).map((b: any) => String(b.zone || '').trim()).filter(Boolean))
    );

    return NextResponse.json({
      success: true,
      products: products || [],
      categories: categories || [],
      variants: variants || [],
      lotToProductId,
      zones,
    });
  } catch (err: any) {
    console.error('[Bulk Stock Import GET Error]:', err);
    return NextResponse.json({ error: err?.message || 'Server error' }, { status: 500 });
  }
}

/**
 * POST: Atomically imports a verified stock matrix:
 *   1. Matches or auto-creates Products per Lot (e.g. Lot 03 vs Lot 30HP)
 *   2. Upserts Product Variants with canonical TPL-COLOR-SIZE-LOT SKU & Barcode
 *   3. Logs deltas into stock_ledger (item_type: 'finished_variant')
 *   4. Syncs location bins in erp_warehouse_bins (e.g. Room 1)
 *   5. Revalidates Storefront caches & queues Back-in-Stock WhatsApp alerts
 */
export async function POST(request: NextRequest) {
  try {
    const auth = await verifyApiPermission(['erp_stock_ledger', 'erp_warehouse_bins', 'products']);
    if (!auth.allowed) {
      return NextResponse.json(
        { error: auth.status === 401 ? 'Unauthorized' : 'Forbidden: Missing permission' },
        { status: auth.status }
      );
    }

    const body = await request.json();
    const clientBatchId = String(body.client_batch_id || '').trim();
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const importBatchId = uuidRegex.test(clientBatchId) ? clientBatchId : crypto.randomUUID();
    const mode: 'set' | 'add' = body.mode === 'add' ? 'add' : 'set';
    const locationName = String(body.location_name || 'Room 1').trim() || 'Room 1';
    const stockDate = String(body.stock_date || new Date().toISOString().split('T')[0]).trim();
    const syncWarehouseBins = body.sync_warehouse_bins !== false;
    const defaultActive = body.default_product_status === 'active';
    const defaultBasePrice = Math.max(1, Number(body.default_base_price || 999));
    const defaultMrp = Math.max(defaultBasePrice, Number(body.default_mrp || 1599));
    const defaultGstPercent = Number(body.default_gst_percent ?? (defaultBasePrice <= 1000 ? 5 : 12));
    const syncPricesToExisting = body.sync_prices_to_existing !== false;
    const lotMappings: Record<string, LotMappingOverride> = body.lot_mappings || {};
    const rows: BulkImportRowInput[] = Array.isArray(body.rows) ? body.rows : [];

    if (rows.length === 0) {
      return NextResponse.json({ error: 'No stock rows provided to import' }, { status: 400 });
    }

    const supabase = createClient() as any;

    // Idempotency guard: prevent duplicate commits if the same batch_id is submitted twice
    if (uuidRegex.test(clientBatchId)) {
      const { data: existingBatch } = await supabase
        .from('stock_ledger')
        .select('id')
        .eq('ref_id', importBatchId)
        .limit(1);
      if (existingBatch && existingBatch.length > 0) {
        return NextResponse.json({
          success: true,
          duplicate_prevented: true,
          batch_id: importBatchId,
          mode,
          location_name: locationName,
          summary: {
            products_created: 0,
            variants_created: 0,
            variants_updated: 0,
            ledger_entries_created: 0,
            bins_synced: 0,
            total_pieces_synced: 0,
            alerts_queued: 0,
          },
          sample_skus: [],
          message: 'Yeh stock sheet batch pehle hi sync ho chuka hai (duplicate entry prevented).',
        });
      }
    }

    const [
      { data: existingProducts, error: pErr },
      { data: categories, error: cErr },
      { data: existingVariants, error: vErr },
    ] = await Promise.all([
      supabase
        .from('products')
        .select('id, name, slug, category_id, base_price, mrp, is_active')
        .limit(1000),
      supabase.from('categories').select('id, name, slug').order('sort', { ascending: true }),
      supabase
        .from('product_variants')
        .select('id, product_id, sku, size, color, stock_qty, price, barcode')
        .limit(5000),
    ]);

    if (pErr) throw pErr;
    if (cErr) throw cErr;
    if (vErr) throw vErr;

    const productsById = new Map<string, any>();
    const usedSlugs = new Set<string>();
    const lotProductMap = new Map<string, any>();

    for (const p of existingProducts || []) {
      productsById.set(p.id, p);
      if (p.slug) usedSlugs.add(String(p.slug).toLowerCase());
      const inferredLot = inferLotFromText(`${p.name} ${p.slug}`, '');
      if (inferredLot && !lotProductMap.has(inferredLot)) {
        lotProductMap.set(inferredLot, p);
      }
    }

    const variantsBySku = new Map<string, any>();
    const variantsByComp = new Map<string, any>();
    for (const v of existingVariants || []) {
      if (v.sku) {
        variantsBySku.set(String(v.sku).trim().toUpperCase(), v);
        const parsed = parseTolandVariantSku(v.sku);
        if (parsed?.lotToken && v.product_id && productsById.has(v.product_id) && !lotProductMap.has(parsed.lotToken)) {
          lotProductMap.set(parsed.lotToken, productsById.get(v.product_id));
        }
      }
      const compKey = `${v.product_id}::${String(v.color || '').trim().toLowerCase()}::${String(v.size || '').trim().toLowerCase()}`;
      if (!variantsByComp.has(compKey)) {
        variantsByComp.set(compKey, v);
      }
    }

    // 1. Resolve or create products per unique Lot in this sheet
    const uniqueLotMetas = new Map<string, ReturnType<typeof parseLotMetadata>>();
    for (const r of rows) {
      const meta = parseLotMetadata(r.lot_code || r.lot_raw, r.garment_type);
      if (!uniqueLotMetas.has(meta.lotCode)) {
        uniqueLotMetas.set(meta.lotCode, meta);
      }
    }

    let productsCreatedCount = 0;
    let productsPriceUpdatedCount = 0;
    const touchedProducts = new Map<string, any>();

    const computeSmartSalePrice = (mrpVal: number): number => {
      const r = Math.round((mrpVal * 0.85) / 10) * 10 - 1;
      return Math.max(199, Math.min(mrpVal, r));
    };

    const maybeSyncExistingPrices = async (
      prod: any,
      lotCode: string,
      meta: ReturnType<typeof parseLotMetadata>,
      mapping: LotMappingOverride
    ) => {
      if (!prod?.id) return prod;
      const lotRows = rows.filter(
        (r) => parseLotMetadata(r.lot_code || r.lot_raw, r.garment_type).lotCode === lotCode
      );
      const primaryFit = String(lotRows.find((r) => r.fit)?.fit || 'Regular').trim();
      const targetCatId = matchCategoryIdByKeywords(
        inferCategoryKeywordsFromFit(primaryFit, meta.garmentType),
        categories || []
      );

      const patch: Record<string, any> = {};
      if (targetCatId && targetCatId !== prod.category_id && !mapping.category_id) {
        patch.category_id = targetCatId;
      }

      if (syncPricesToExisting) {
        const lotMrp = Number(lotRows.find((r) => Number(r.unit_mrp || 0) > 0)?.unit_mrp || 0);
        const nextMrp = Number(mapping.mrp || lotMrp || 0);
        const explicitBase = Number(mapping.base_price || 0);

        if (nextMrp > 0 && Math.round(nextMrp) !== Math.round(Number(prod.mrp || 0))) {
          patch.mrp = Math.round(nextMrp);
        }
        if (explicitBase > 0 && Math.round(explicitBase) !== Math.round(Number(prod.base_price || 0))) {
          patch.base_price = Math.round(explicitBase);
        } else if (
          nextMrp > 0 &&
          nextMrp !== 1599 &&
          (Number(prod.base_price || 0) === 999 || Number(prod.base_price || 0) > nextMrp)
        ) {
          patch.base_price = computeSmartSalePrice(nextMrp);
        }
      }

      if (Object.keys(patch).length > 0) {
        if (patch.base_price) {
          patch.gst_percent = patch.base_price <= 1000 ? 5 : 12;
        }
        patch.updated_at = new Date().toISOString();
        const { error: pUpdErr } = await supabase
          .from('products')
          .update(patch)
          .eq('id', prod.id);
        if (!pUpdErr) {
          if (patch.base_price) {
            await supabase
              .from('product_variants')
              .update({ price: patch.base_price, updated_at: patch.updated_at })
              .eq('product_id', prod.id);
          }
          if (patch.mrp || patch.base_price) productsPriceUpdatedCount++;
          return { ...prod, ...patch };
        }
      }
      return prod;
    };

    for (const [lotCode, meta] of Array.from(uniqueLotMetas.entries())) {
      const mapping = lotMappings[lotCode] || {};
      if (mapping.action === 'skip') continue;

      if (mapping.action !== 'create' && mapping.product_id && productsById.has(mapping.product_id)) {
        const syncedProd = await maybeSyncExistingPrices(
          productsById.get(mapping.product_id),
          lotCode,
          meta,
          mapping
        );
        lotProductMap.set(lotCode, syncedProd);
        touchedProducts.set(syncedProd.id, syncedProd);
        continue;
      }

      if (mapping.action !== 'create' && lotProductMap.has(lotCode)) {
        const syncedProd = await maybeSyncExistingPrices(
          lotProductMap.get(lotCode),
          lotCode,
          meta,
          mapping
        );
        lotProductMap.set(lotCode, syncedProd);
        touchedProducts.set(syncedProd.id, syncedProd);
        continue;
      }

      // Auto-create product for this Lot
      const prodName = String(mapping.product_name || meta.defaultProductName).trim();
      let candidateSlug = meta.defaultSlug;
      let suffix = 2;
      while (usedSlugs.has(candidateSlug.toLowerCase())) {
        candidateSlug = `${meta.defaultSlug}-${suffix++}`;
      }
      usedSlugs.add(candidateSlug.toLowerCase());

      const lotRows = rows.filter(
        (r) => parseLotMetadata(r.lot_code || r.lot_raw, r.garment_type).lotCode === lotCode
      );
      const lotMrp = Number(lotRows.find((r) => Number(r.unit_mrp || 0) > 0)?.unit_mrp || 0);
      const primaryFit = String(lotRows.find((r) => r.fit)?.fit || 'Regular').trim();

      const mrp = Math.max(1, Math.round(Number(mapping.mrp || lotMrp || defaultMrp)));
      const basePrice = Math.max(
        1,
        Math.round(
          Number(
            mapping.base_price ||
              (lotMrp > 0 && lotMrp !== 1599 ? computeSmartSalePrice(lotMrp) : defaultBasePrice)
          )
        )
      );
      const gstPercent = Number(mapping.gst_percent ?? (basePrice <= 1000 ? 5 : 12));
      const isActive = mapping.is_active !== undefined ? Boolean(mapping.is_active) : defaultActive;
      const categoryId =
        mapping.category_id ||
        matchCategoryIdByKeywords(
          inferCategoryKeywordsFromFit(primaryFit, meta.garmentType),
          categories || []
        ) ||
        (await resolveOrCreateProductCategoryId(supabase, {
          name: prodName,
          garmentType: meta.garmentType,
        }));

      const { data: createdProd, error: createProdErr } = await supabase
        .from('products')
        .insert({
          name: prodName,
          slug: candidateSlug,
          description: `Crafted in-house at TOLAND Nalanda — authentic heavyweight ${meta.garmentLabel} (${primaryFit} fit) with reinforced bartacks & enzyme wash.`,
          category_id: categoryId,
          base_price: basePrice,
          mrp,
          gst_percent: gstPercent,
          hsn_code: '620342',
          is_active: isActive,
          is_featured: false,
          meta_title: `${prodName} | TOLAND Denim`,
          meta_description: `Shop ${prodName} direct from TOLAND Nalanda factory.`,
        })
        .select('id, name, slug, category_id, base_price, mrp, is_active')
        .single();

      if (createProdErr || !createdProd) {
        throw createProdErr || new Error(`Failed to create product for Lot ${lotCode}`);
      }

      productsCreatedCount++;
      productsById.set(createdProd.id, createdProd);
      lotProductMap.set(lotCode, createdProd);
      touchedProducts.set(createdProd.id, createdProd);
    }

    // 2. Flatten & deduplicate SKU operations across rows
    // (In case the same Lot + Color + Size appears across multiple locations, combine qty for variant & track per-location bins)
    const skuCellMap = new Map<
      string,
      {
        sku: string;
        lotCode: string;
        garmentType: 'half_pant' | 'shirt' | 'cotton_linen' | 'jeans';
        product: any;
        fit: string;
        color: string;
        size: string;
        qty: number;
        locationQtys: Map<string, number>;
      }
    >();

    for (const row of rows) {
      const meta = parseLotMetadata(row.lot_code || row.lot_raw, row.garment_type);
      const mapping = lotMappings[meta.lotCode];
      if (mapping?.action === 'skip') continue;

      const product = lotProductMap.get(meta.lotCode);
      if (!product) continue;

      const color = String(row.color || 'Indigo').trim();
      const fit = String(row.fit || 'Regular').trim() || 'Regular';
      const rowLoc = String(row.location || locationName || 'Room 1').trim() || 'Room 1';
      const sizeEntries = Object.entries(row.sizes || {});

      for (const [rawSize, rawQty] of sizeEntries) {
        const size = String(rawSize).trim();
        const qty = Math.max(0, Math.round(Number(rawQty) || 0));
        if (!size || qty <= 0) continue;

        const sku =
          String(row.custom_skus?.[size] || '').trim().toUpperCase() ||
          buildTolandVariantSku({
            color,
            size,
            lot: meta.lotCode,
            garmentType: meta.garmentType,
          });

        const existingAgg = skuCellMap.get(sku);
        if (existingAgg) {
          existingAgg.qty += qty;
          existingAgg.locationQtys.set(rowLoc, (existingAgg.locationQtys.get(rowLoc) || 0) + qty);
        } else {
          const locationQtys = new Map<string, number>();
          locationQtys.set(rowLoc, qty);
          skuCellMap.set(sku, {
            sku,
            lotCode: meta.lotCode,
            garmentType: meta.garmentType,
            product,
            fit,
            color,
            size,
            qty,
            locationQtys,
          });
        }
      }
    }

    const cells = Array.from(skuCellMap.values());
    if (cells.length === 0) {
      return NextResponse.json({ error: 'No positive size quantities found to import' }, { status: 400 });
    }

    const nowIso = new Date().toISOString();

    let variantsCreated = 0;
    let variantsUpdated = 0;
    let ledgerEntriesCreated = 0;
    let totalPiecesSynced = 0;

    const ledgerRowsToInsert: any[] = [];
    const binRowsToUpsert: any[] = [];
    const restockedByProduct = new Map<string, Set<string>>();
    const pendingUpdates: Array<{ id: string; fields: Record<string, any>; cell: typeof cells[number]; oldQty: number; newQty: number }> = [];
    const pendingInserts: Array<{ row: Record<string, any>; cell: typeof cells[number] }> = [];

    const zonePrefix = normalizeSkuToken(locationName, 'ROOM1').slice(0, 8);

    // 3. Separate updates vs batch inserts
    for (const cell of cells) {
      const compKey = `${cell.product.id}::${cell.color.toLowerCase()}::${cell.size.toLowerCase()}`;
      const existing = variantsBySku.get(cell.sku) || variantsByComp.get(compKey);

      if (existing) {
        const oldQty = Number(existing.stock_qty || 0);
        const newQty = mode === 'add' ? oldQty + cell.qty : cell.qty;
        const updateFields: Record<string, any> = {
          stock_qty: newQty,
          fit: cell.fit || 'Regular',
          updated_at: nowIso,
        };
        if (!existing.barcode) {
          updateFields.barcode = cell.sku;
        }
        pendingUpdates.push({ id: existing.id, fields: updateFields, cell, oldQty, newQty });
      } else {
        pendingInserts.push({
          row: {
            product_id: cell.product.id,
            sku: cell.sku,
            size: cell.size,
            fit: cell.fit || 'Regular',
            color: cell.color,
            wash: `${cell.color} Wash`,
            price: Number(cell.product.base_price || defaultBasePrice),
            stock_qty: cell.qty,
            barcode: cell.sku,
          },
          cell,
        });
      }
    }

    const recordSyncedCell = (
      variantId: string,
      cell: typeof cells[number],
      oldQty: number,
      newQty: number
    ) => {
      totalPiecesSynced += cell.qty;
      touchedProducts.set(cell.product.id, cell.product);

      const delta = newQty - oldQty;
      if (delta !== 0) {
        ledgerRowsToInsert.push({
          item_type: 'finished_variant',
          item_id: variantId,
          change: delta,
          reason: mode === 'add' ? 'production_in' : 'adjustment',
          ref_id: importBatchId,
        });
      }

      if (cell.product.is_active && oldQty <= 0 && newQty > 0) {
        if (!restockedByProduct.has(cell.product.id)) {
          restockedByProduct.set(cell.product.id, new Set());
        }
        restockedByProduct.get(cell.product.id)!.add(cell.size);
      }

      if (syncWarehouseBins) {
        const colorCode = normalizeSkuToken(cell.color, 'COL');
        const sizeCode = normalizeSkuToken(cell.size, 'SZ');
        const rackCode = `LOT-${cell.lotCode}`;
        for (const [locName, locQty] of Array.from(cell.locationQtys.entries())) {
          const locPrefix = normalizeSkuToken(locName, zonePrefix).slice(0, 8);
          const binCode = `${locPrefix}-${cell.lotCode}-${colorCode}-${sizeCode}`;
          binRowsToUpsert.push({
            zone: locName,
            rack: rackCode,
            shelf: `SZ-${sizeCode}`,
            bin_code: binCode,
            item_type: 'finished_goods',
            sku: cell.sku,
            product_id: cell.product.id,
            variant_id: variantId,
            capacity_qty: Math.max(100, locQty),
            current_qty: mode === 'add' ? locQty : locQty,
            notes: `Bulk OCR Import (${stockDate}) · ${locName} · Lot ${cell.lotCode} ${cell.color}`,
          });
        }
      }
    };

    // Execute updates in chunks of 20
    const CHUNK_SIZE = 20;
    for (let i = 0; i < pendingUpdates.length; i += CHUNK_SIZE) {
      const chunk = pendingUpdates.slice(i, i + CHUNK_SIZE);
      const results = await Promise.all(
        chunk.map((item) =>
          supabase
            .from('product_variants')
            .update(item.fields)
            .eq('id', item.id)
            .select('id')
            .single()
        )
      );
      for (let j = 0; j < results.length; j++) {
        const res = results[j];
        if (res.error) throw res.error;
        const item = chunk[j];
        variantsUpdated++;
        recordSyncedCell(item.id, item.cell, item.oldQty, item.newQty);
      }
    }

    // Batch insert all new variants in chunks of 100
    for (let i = 0; i < pendingInserts.length; i += 100) {
      const chunk = pendingInserts.slice(i, i + 100);
      const { data: insertedRows, error: inErr } = await supabase
        .from('product_variants')
        .insert(chunk.map((c) => c.row))
        .select('id, sku');

      if (inErr) throw inErr;
      const insertedBySku = new Map<string, string>(
        (insertedRows || []).map((r: any) => [String(r.sku).toUpperCase(), r.id])
      );
      for (const item of chunk) {
        const newId = insertedBySku.get(item.cell.sku);
        if (newId) {
          variantsCreated++;
          recordSyncedCell(newId, item.cell, 0, item.cell.qty);
        }
      }
    }

    // 4. Bulk insert stock_ledger audit logs
    if (ledgerRowsToInsert.length > 0) {
      const { error: ledErr } = await supabase.from('stock_ledger').insert(ledgerRowsToInsert);
      if (ledErr) throw ledErr;
      ledgerEntriesCreated = ledgerRowsToInsert.length;
    }

    // 5. Bulk upsert erp_warehouse_bins
    let binsSyncedCount = 0;
    if (syncWarehouseBins && binRowsToUpsert.length > 0) {
      const { error: binErr } = await supabase
        .from('erp_warehouse_bins')
        .upsert(binRowsToUpsert, { onConflict: 'bin_code' });
      if (binErr) {
        console.warn('[Bulk Import Bin Sync Warning]:', binErr);
      } else {
        binsSyncedCount = binRowsToUpsert.length;
      }
    }

    // 6. Storefront cache revalidation
    try {
      revalidatePath('/');
      revalidatePath('/products');
      for (const prod of Array.from(touchedProducts.values())) {
        if (prod?.slug) {
          revalidatePath(`/products/${prod.slug}`);
        }
      }
    } catch (revalErr) {
      console.warn('[Bulk Import Revalidate Warning]:', revalErr);
    }

    // 7. Trigger Back-in-Stock WhatsApp notifications for active restocked products
    let alertsQueued = 0;
    if (restockedByProduct.size > 0) {
      try {
        const adminDb = createAdminClient();
        for (const [productId, restockedSizes] of Array.from(restockedByProduct.entries())) {
          const prod = productsById.get(productId);
          if (!prod?.is_active) continue;

          const { data: waitingLeads } = (await adminDb
            .from('leads')
            .select('id, phone, name, notes')
            .eq('source', 'out_of_stock_alert')
            .eq('stage', 'new')
            .ilike('notes', `%Product ID: ${productId}%`)) as any;

          for (const lead of waitingLeads || []) {
            const sizeMatch = String(lead.notes || '').match(/Size:\s*([^|]+)/i);
            const reqSize = sizeMatch ? sizeMatch[1].trim() : '';
            if (reqSize && reqSize !== 'N/A' && !restockedSizes.has(reqSize)) continue;

            const cleanPhone = String(lead.phone || '').replace(/\D/g, '');
            if (cleanPhone.length < 10) continue;

            const prodLink = `https://toland-web.vercel.app/products/${prod.slug}`;
            const waText =
              `🎉 *BACK IN STOCK ALERT — TOLAND Denim!*\n\n` +
              `Namaste! Aapke wait kiye hue *${prod.name}*` +
              `${reqSize && reqSize !== 'N/A' ? ` (Waist Size: *${reqSize}*)` : ''} ka fresh stock hamari Nalanda unit (${locationName}) me update ho gaya hai!\n\n` +
              `👉 *Order Now:*\n${prodLink}`;

            await (adminDb.from('wa_messages') as any).insert({
              direction: 'outbound',
              phone: cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone,
              body: waText,
              priority: 1,
              template_key: 'back_in_stock_alert',
              status: 'queued',
              metadata: { product_id: productId, size: reqSize, lead_id: lead.id },
            });

            await (adminDb.from('leads') as any)
              .update({
                stage: 'contacted',
                notes: `${lead.notes || ''} | Auto-notified back-in-stock on ${new Date().toISOString().split('T')[0]}`,
              })
              .eq('id', lead.id);

            alertsQueued++;
          }
        }
      } catch (waErr) {
        console.warn('[Bulk Import Back-in-Stock Alert Warning]:', waErr);
      }
    }

    return NextResponse.json({
      success: true,
      batch_id: importBatchId,
      mode,
      location_name: locationName,
      summary: {
        products_created: productsCreatedCount,
        products_price_updated: productsPriceUpdatedCount,
        variants_created: variantsCreated,
        variants_updated: variantsUpdated,
        ledger_entries_created: ledgerEntriesCreated,
        bins_synced: binsSyncedCount,
        total_pieces_synced: totalPiecesSynced,
        alerts_queued: alertsQueued,
      },
      sample_skus: cells.slice(0, 6).map((c) => c.sku),
      message: `Synced ${variantsCreated + variantsUpdated} SKUs (${totalPiecesSynced} pcs) across Catalog, Stock Ledger & ${locationName} Bins!`,
    });
  } catch (err: any) {
    console.error('[Bulk Stock Import POST Error]:', err);
    return NextResponse.json({ error: err?.message || 'Failed to commit bulk stock import' }, { status: 500 });
  }
}
